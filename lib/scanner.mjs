import { closeSync, existsSync, lstatSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, isAbsolute, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONV_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|bmp|heic|heif)$/i;
const MB = 1024 * 1024;
const KB = 1024;
const MAX_FULL_PARSE_BYTES = 16 * MB;
const TAIL_READ_BYTES = 512 * KB;
const BASE64_FACTOR = 1.33;

// Calibrated real HTTP/2 request text payload factor (~5.6 bytes/token)
export const BYTES_PER_TOKEN = 5.6;

// Per-page rendered raster size before Base64 when read_file uses PDF page_image
const PDF_PAGE_IMAGE_BYTES = {
  low: 65 * KB,
  medium: 145 * KB,
  high: 300 * KB
};

const FALLBACK_IMAGE_BYTES = {
  low: 90 * KB,
  medium: 220 * KB,
  high: 450 * KB
};

export const THRESHOLDS = {
  perCallMB: { warn: 3.0, danger: 8.0 },
  lastTurnMB: { warn: 20.0, danger: 60.0 },
  estTotalUpMB: { warn: 250, danger: 600 },
  mediaMB: { warn: 2.0, danger: 5.5 }
};

function round1(n) {
  return Math.round(n * 10) / 10;
}

function clampPct(val, dangerMax) {
  if (!Number.isFinite(val) || val <= 0 || dangerMax <= 0) return 0;
  return Math.min(100, Math.round((val / dangerMax) * 100));
}

function resolveBrainRoot(home = homedir()) {
  return join(home, '.gemini', 'antigravity', 'brain');
}

function readTailText(filePath, size, maxBytes) {
  let fd = -1;
  try {
    fd = openSync(filePath, 'r');
    const len = Math.min(size, maxBytes);
    const buf = Buffer.allocUnsafe(len);
    const bytesRead = readSync(fd, buf, 0, len, Math.max(0, size - len));
    let txt = buf.subarray(0, bytesRead).toString('utf8');
    if (size > len) {
      const nl = txt.indexOf('\n');
      if (nl >= 0) txt = txt.slice(nl + 1);
    }
    return txt;
  } catch {
    return '';
  } finally {
    if (fd >= 0) { try { closeSync(fd); } catch {} }
  }
}

function normalizeComparePath(p) {
  const full = normalize(resolve(p));
  return process.platform === 'win32' ? full.toLowerCase() : full;
}

function resolveSafeConvFile(rawUri, convDir, convPrefixNorm) {
  if (typeof rawUri !== 'string' || !rawUri) return null;
  let filePath = rawUri.trim();
  if (filePath.startsWith('file://')) {
    try { filePath = fileURLToPath(filePath); } catch { return null; }
  }
  if (!isAbsolute(filePath)) return null;
  const norm = normalize(resolve(filePath));
  const cmp = process.platform === 'win32' ? norm.toLowerCase() : norm;
  if (!cmp.startsWith(convPrefixNorm)) return null;
  try {
    const st = lstatSync(norm);
    if (st.isSymbolicLink() || !st.isFile()) return null;
    return { normKey: cmp, size: st.size };
  } catch {
    return null;
  }
}

function parsePdfReadInfo(contentText) {
  const txt = typeof contentText === 'string' ? contentText : '';
  const hasPageImage = /ContentLayers=\[[^\]]*page_image/i.test(txt);
  const hasPageTextOnly = !hasPageImage && /ContentLayers=\[\s*page_text\s*\]/i.test(txt);
  const resMatch = txt.match(/MediaResolution=(low|medium|high)/i);
  const resolution = resMatch ? resMatch[1].toLowerCase() : 'medium';
  let pages = 5;
  const rangeMatch = txt.match(/StartPage=(\d+)\s*,\s*EndPage=(\d+)/i);
  if (rangeMatch) {
    const s = Number.parseInt(rangeMatch[1], 10) || 1;
    const e = Number.parseInt(rangeMatch[2], 10) || s;
    pages = Math.max(1, Math.min(100, e - s + 1));
  } else {
    const singleMatch = txt.match(/Showing page (\d+)\b/i);
    if (singleMatch) pages = 1;
  }
  return { hasPageImage, hasPageTextOnly, resolution, pages };
}

function scanUnreferencedImageDir(dirPath, activeSinceMs, referencedKeys, deadlineMs) {
  let diskImageCount = 0, diskImageBytes = 0, extraActiveCount = 0, extraActiveBytes = 0;
  if (!dirPath || !existsSync(dirPath)) {
    return { diskImageCount, diskImageBytes, extraActiveCount, extraActiveBytes };
  }
  const stack = [dirPath];
  while (stack.length > 0 && Date.now() <= deadlineMs) {
    const cur = stack.pop();
    let entries;
    try { entries = readdirSync(cur, { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      if (ent.isSymbolicLink()) continue;
      const full = join(cur, ent.name);
      if (ent.isDirectory()) {
        stack.push(full);
      } else if (ent.isFile() && IMAGE_EXT_RE.test(ent.name)) {
        try {
          const st = lstatSync(full);
          if (!st.isSymbolicLink() && st.isFile()) {
            diskImageCount += 1;
            diskImageBytes += st.size;
            const key = normalizeComparePath(full);
            if (!referencedKeys.has(key) && (!activeSinceMs || st.mtimeMs >= activeSinceMs)) {
              extraActiveCount += 1;
              extraActiveBytes += st.size;
            }
          }
        } catch {}
      }
    }
  }
  return { diskImageCount, diskImageBytes, extraActiveCount, extraActiveBytes };
}

function inspectTranscript(logsDir, convDir, convPrefixNorm) {
  const compactPath = join(logsDir, 'transcript.jsonl');
  const fullPath = join(logsDir, 'transcript_full.jsonl');
  let compactBytes = 0, fullBytes = 0;
  try { compactBytes = statSync(compactPath).size; } catch {}
  try { fullBytes = statSync(fullPath).size; } catch {}

  const target = compactBytes > 0 ? compactPath : (fullBytes > 0 ? fullPath : '');
  const targetSize = compactBytes > 0 ? compactBytes : fullBytes;
  const tailOnly = targetSize > MAX_FULL_PARSE_BYTES;
  const referencedKeys = new Set();

  let steps = 0, userTurns = 0, modelCalls = 0;
  let lastNewTok = 0, lastCacheTok = 0, lastTotalTok = 0, prevTotalTok = 0;
  let sumUploadBytes = 0, compactCount = 0, compactAtMs = 0, compactedMediaItems = 0;
  let activeImageCount = 0, activeImageRawBytes = 0;
  let activePdfImageReads = 0, activePdfImagePages = 0, activePdfImageRawBytes = 0;
  let activePdfTextReads = 0, activePdfTextPages = 0;
  let curTurnCalls = 0, curTurnUploadBytes = 0;
  let prevTurnCalls = 0, prevTurnUploadBytes = 0;

  if (target) {
    const text = tailOnly ? readTailText(target, targetSize, TAIL_READ_BYTES) : (() => {
      try { return readFileSync(target, 'utf8'); } catch { return ''; }
    })();
    for (const raw of text.split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      steps += 1;
      const sm = line.match(/"step_index"\s*:\s*(\d+)/);
      if (sm) {
        const idx = Number.parseInt(sm[1], 10) + 1;
        if (idx > steps) steps = idx;
      }
      if (line.includes('"USER_INPUT"')) {
        userTurns += 1;
        if (curTurnCalls > 0) {
          prevTurnCalls = curTurnCalls;
          prevTurnUploadBytes = curTurnUploadBytes;
          curTurnCalls = 0;
          curTurnUploadBytes = 0;
        }
      }
      if (line.includes('"media":[')) {
        try {
          const obj = JSON.parse(line);
          if (Array.isArray(obj.media)) {
            const contentStr = typeof obj.content === 'string' ? obj.content : '';
            for (const item of obj.media) {
              const uri = typeof item?.uri === 'string' ? item.uri : '';
              const mime = typeof item?.mime_type === 'string' ? item.mime_type.toLowerCase() : '';
              const safe = resolveSafeConvFile(uri, convDir, convPrefixNorm);
              if (safe) referencedKeys.add(safe.normKey);
              if (mime === 'application/pdf' || /\.pdf$/i.test(uri)) {
                const pdf = parsePdfReadInfo(contentStr);
                if (pdf.hasPageTextOnly) {
                  activePdfTextReads += 1;
                  activePdfTextPages += pdf.pages;
                } else {
                  const perPage = PDF_PAGE_IMAGE_BYTES[pdf.resolution] || PDF_PAGE_IMAGE_BYTES.medium;
                  activePdfImageReads += 1;
                  activePdfImagePages += pdf.pages;
                  activePdfImageRawBytes += pdf.pages * perPage;
                }
              } else if (mime.startsWith('image/') || IMAGE_EXT_RE.test(uri)) {
                const rm = contentStr.match(/MediaResolution=(low|medium|high)/i);
                const resKey = rm ? rm[1].toLowerCase() : 'medium';
                const bytes = safe ? safe.size : (FALLBACK_IMAGE_BYTES[resKey] || FALLBACK_IMAGE_BYTES.medium);
                activeImageCount += 1;
                activeImageRawBytes += bytes;
              }
            }
          }
        } catch {}
      }
      if (line.includes('"PLANNER_RESPONSE"')) {
        modelCalls += 1;
        const mi = line.match(/"input_tokens"\s*:\s*(\d+)/);
        const mc = line.match(/"cache_read_tokens"\s*:\s*(\d+)/);
        const it = mi ? Number.parseInt(mi[1], 10) || 0 : 0;
        const cr = mc ? Number.parseInt(mc[1], 10) || 0 : 0;
        const tot = it + cr;
        if (tot > 0) {
          const compacted = (prevTotalTok >= 50000 && tot < prevTotalTok * 0.6 && (prevTotalTok - tot) >= 30000)
            || (prevTotalTok >= 25000 && cr === 0 && tot < prevTotalTok * 0.65 && (prevTotalTok - tot) >= 15000);
          if (compacted) {
            compactCount += 1;
            compactedMediaItems += (activeImageCount + activePdfImageReads);
            activeImageCount = 0;
            activeImageRawBytes = 0;
            activePdfImageReads = 0;
            activePdfImagePages = 0;
            activePdfImageRawBytes = 0;
            activePdfTextReads = 0;
            activePdfTextPages = 0;
            const tm = line.match(/"created_at"\s*:\s*"([^"]+)"/);
            if (tm) {
              const parsed = Date.parse(tm[1]);
              if (Number.isFinite(parsed)) compactAtMs = parsed;
            }
          }
          prevTotalTok = tot;
          lastNewTok = it;
          lastCacheTok = cr;
          lastTotalTok = tot;
          const stepUp = (tot * BYTES_PER_TOKEN) + ((activeImageRawBytes + activePdfImageRawBytes) * BASE64_FACTOR);
          sumUploadBytes += stepUp;
          curTurnCalls += 1;
          curTurnUploadBytes += stepUp;
        }
      }
    }
    if (tailOnly && targetSize > TAIL_READ_BYTES) {
      const scale = targetSize / TAIL_READ_BYTES;
      modelCalls = Math.round(modelCalls * scale);
      userTurns = Math.max(1, Math.round(userTurns * scale));
      sumUploadBytes = Math.round(sumUploadBytes * scale);
    }
  }

  const lastTurnCalls = curTurnCalls > 0 ? curTurnCalls : prevTurnCalls;
  const lastTurnUploadBytes = curTurnCalls > 0 ? curTurnUploadBytes : prevTurnUploadBytes;
  const cacheHitPct = lastTotalTok > 0 ? round1((lastCacheTok / lastTotalTok) * 100) : 0;

  return {
    steps, userTurns, modelCalls, lastNewTok, lastCacheTok, lastTotalTok, cacheHitPct,
    sumUploadBytes, compactCount, compactAtMs, compactedMediaItems,
    activeImageCount, activeImageRawBytes,
    activePdfImageReads, activePdfImagePages, activePdfImageRawBytes,
    activePdfTextReads, activePdfTextPages,
    lastTurnCalls, lastTurnUploadBytes, referencedKeys, compactBytes, fullBytes, tailOnly
  };
}

function judgeOne(value, warn, danger) {
  const pct = clampPct(value, danger);
  const level = value >= danger ? 'danger' : (value >= warn ? 'warn' : 'ok');
  return { level, pct };
}

function buildDiagnosis(level, m) {
  if (level === 'ok') {
    let reason = '会话刚起步，估算上传负载很轻';
    if (m.activePdfTextReads > 0 && m.mediaPerCallMB === 0) {
      reason = `单步估算约 ${m.perCallMB} MB · 纯文本 PDF (${m.activePdfTextReads}次) 无二进制重传`;
    } else if (m.lastTurnCalls > 0) {
      reason = `估算轻载 · 最近一轮 Loop ${m.lastTurnCalls} 步约传 ${m.lastTurnMB} MB`;
    }
    return {
      primaryReason: reason,
      advice: '当前单步估算上传很轻，安心继续对话，无需压缩上下文。'
    };
  }
  if (m.imagePerCallMB >= 1.2 && m.imageSharePct >= 40) {
    return {
      primaryReason: `主因：${m.activeImageCount} 张活跃图片每步约重传 ${m.imagePerCallMB} MB（占 ${m.imageSharePct}%）`,
      advice: level === 'danger'
        ? '活跃图片在 Loop 每一步都会 Base64 重传！建议立刻 /compact 或把结论存为文字后新开会话。'
        : '活跃图片拉高了每步估算重传负载，看图阶段结束后建议 /compact 或派子代理隔离看图。'
    };
  }
  if (m.pdfImagePerCallMB >= 1.2 && m.pdfImageSharePct >= 35) {
    return {
      primaryReason: `主因：PDF 渲染页图（${m.activePdfImagePages} 页）每步约重传 ${m.pdfImagePerCallMB} MB`,
      advice: 'PDF page_image 渲染页会随每步 Loop 重传；纯文字文献优先读 page_text，读完建议 /compact。'
    };
  }
  if (m.perCallJudge.level !== 'ok') {
    const kTok = Math.round(m.lastTotalTok / 1000);
    return {
      primaryReason: `主因：当前上下文达 ${kTok}K tok（每步估算上传约 ${m.perCallMB} MB）`,
      advice: level === 'danger'
        ? '单步估算上传偏重且易触发断流，建议阶段完成后立刻输入 /compact 原地瘦身。'
        : '长文本上下文每跑一步 Loop 都要重传数 MB，阶段任务完成后可 /compact 减轻负载。'
    };
  }
  return {
    primaryReason: `主因：最近一轮 Loop 连续 ${m.lastTurnCalls} 步，单轮估算共传约 ${m.lastTurnMB} MB`,
    advice: '单步估算体量适中，但串行 Loop 步数偏多放大了单轮负载；合并指令减少串行步数更省流量。'
  };
}

export function scanConversationHealth(conversationId, { brainRoot = resolveBrainRoot() } = {}) {
  const now = Date.now();
  if (typeof conversationId !== 'string' || !CONV_ID_RE.test(conversationId)) {
    return {
      conversationId: '',
      level: 'idle',
      label: '无会话',
      primaryReason: '',
      advice: '进入任意对话后基于日志与活跃媒体体量估算单步与每轮 Loop 上传负载（仅供参考）。',
      updatedAt: now,
      metrics: null
    };
  }

  const convDir = join(brainRoot, conversationId);
  const baseCmp = normalizeComparePath(convDir);
  const sep = process.platform === 'win32' ? '\\' : '/';
  const convPrefixNorm = (baseCmp.endsWith('\\') || baseCmp.endsWith('/')) ? baseCmp : (baseCmp + sep);
  const sysDir = join(convDir, '.system_generated');
  const logsDir = join(sysDir, 'logs');
  const deadline = now + 800;

  const tr = inspectTranscript(logsDir, convDir, convPrefixNorm);
  let stepDirs = 0;
  try {
    const stepsPath = join(sysDir, 'steps');
    if (existsSync(stepsPath)) stepDirs = readdirSync(stepsPath).length;
  } catch {}
  const effectiveSteps = Math.max(tr.steps, stepDirs);
  const effectiveCalls = Math.max(tr.modelCalls, Math.round(effectiveSteps / 2));

  let diskUnrefImages = 0, extraActiveImages = 0, extraActiveImageBytes = 0;
  for (const sub of ['.tempmediaStorage', '.user_uploaded']) {
    const r = scanUnreferencedImageDir(join(convDir, sub), tr.compactAtMs, tr.referencedKeys, deadline);
    diskUnrefImages += r.diskImageCount;
    extraActiveImages += r.extraActiveCount;
    extraActiveImageBytes += r.extraActiveBytes;
  }

  const activeImageCount = tr.activeImageCount + extraActiveImages;
  const activeImageRawBytes = tr.activeImageRawBytes + extraActiveImageBytes;
  const activeImageMB = round1(activeImageRawBytes / MB);
  const activePdfImageMB = round1(tr.activePdfImageRawBytes / MB);
  const activeMediaCount = activeImageCount + tr.activePdfImageReads;
  const activeMediaMB = round1((activeImageRawBytes + tr.activePdfImageRawBytes) / MB);
  const compactedMediaCount = tr.compactedMediaItems + Math.max(0, diskUnrefImages - extraActiveImages);

  const imagePerCallBytes = activeImageRawBytes * BASE64_FACTOR;
  const pdfImagePerCallBytes = tr.activePdfImageRawBytes * BASE64_FACTOR;
  const imagePerCallMB = round1(imagePerCallBytes / MB);
  const pdfImagePerCallMB = round1(pdfImagePerCallBytes / MB);
  const mediaPerCallMB = round1((imagePerCallBytes + pdfImagePerCallBytes) / MB);

  const textPerCallBytes = tr.lastTotalTok > 0
    ? tr.lastTotalTok * BYTES_PER_TOKEN
    : Math.max(tr.compactBytes * 1.1, tr.fullBytes * 0.5);
  const textPerCallMB = round1(textPerCallBytes / MB);
  const perCallBytes = textPerCallBytes + imagePerCallBytes + pdfImagePerCallBytes;
  const perCallMB = round1(perCallBytes / MB);

  const extraTurnBytes = (tr.activeImageRawBytes === 0 && extraActiveImageBytes > 0)
    ? (extraActiveImageBytes * BASE64_FACTOR * Math.max(1, tr.lastTurnCalls))
    : 0;
  const lastTurnCalls = tr.lastTurnCalls;
  const lastTurnMB = round1(((tr.lastTurnUploadBytes + extraTurnBytes) / MB) || (lastTurnCalls > 0 ? perCallMB * lastTurnCalls : 0));
  const estTotalUpMB = round1(
    tr.sumUploadBytes > 0
      ? ((tr.sumUploadBytes + extraTurnBytes) / MB)
      : (perCallMB * Math.max(1, effectiveCalls) * 0.6)
  );

  const callsPerTurn = tr.userTurns > 0 ? round1(tr.modelCalls / tr.userTurns) : (lastTurnCalls || 0);
  const estNextTurnMB = round1(perCallMB * Math.max(1, callsPerTurn || 1));
  const next20CallsMB = round1(perCallMB * 20);

  const perCallJudge = judgeOne(perCallMB, THRESHOLDS.perCallMB.warn, THRESHOLDS.perCallMB.danger);
  const lastTurnJudge = judgeOne(lastTurnMB, THRESHOLDS.lastTurnMB.warn, THRESHOLDS.lastTurnMB.danger);
  const totalUpJudge = judgeOne(estTotalUpMB, THRESHOLDS.estTotalUpMB.warn, THRESHOLDS.estTotalUpMB.danger);
  const mediaJudge = judgeOne(activeMediaMB, THRESHOLDS.mediaMB.warn, THRESHOLDS.mediaMB.danger);

  // Badge color reflects REAL-TIME state only; historical cumulative total never locks red/warn
  let level = perCallJudge.level;
  if (level === 'ok' && perCallMB >= 1.5 && lastTurnJudge.level !== 'ok' && lastTurnCalls >= 5) {
    level = 'warn';
  }
  const label = level === 'danger' ? '过载' : (level === 'warn' ? '偏重' : '正常');
  const cacheDropped = tr.modelCalls >= 2 && tr.lastTotalTok >= 20000 && tr.cacheHitPct < 50;

  const metrics = {
    perCallMB,
    textPerCallMB,
    imagePerCallMB,
    pdfImagePerCallMB,
    mediaPerCallMB,
    textSharePct: perCallMB > 0 ? Math.round((textPerCallMB / perCallMB) * 100) : 100,
    imageSharePct: perCallMB > 0 ? Math.round((imagePerCallMB / perCallMB) * 100) : 0,
    pdfImageSharePct: perCallMB > 0 ? Math.round((pdfImagePerCallMB / perCallMB) * 100) : 0,
    mediaSharePct: perCallMB > 0 ? Math.round((mediaPerCallMB / perCallMB) * 100) : 0,
    perCallJudge,
    lastTurnCalls,
    lastTurnMB,
    lastTurnJudge,
    estNextTurnMB,
    estTotalUpMB,
    next20CallsMB,
    totalUpJudge,
    activeImageCount,
    activeImageMB,
    activePdfImageReads: tr.activePdfImageReads,
    activePdfImagePages: tr.activePdfImagePages,
    activePdfImageMB,
    activePdfTextReads: tr.activePdfTextReads,
    activePdfTextPages: tr.activePdfTextPages,
    activeMediaCount,
    activeMediaMB,
    compactedMediaCount,
    mediaJudge,
    steps: effectiveSteps,
    userTurns: tr.userTurns,
    modelCalls: tr.modelCalls,
    callsPerTurn,
    lastTotalTok: tr.lastTotalTok,
    cacheHitPct: tr.cacheHitPct,
    cacheDropped,
    compactCount: tr.compactCount,
    transcriptMB: round1(Math.max(tr.fullBytes, tr.compactBytes) / MB)
  };

  const { primaryReason, advice } = buildDiagnosis(level, metrics);
  return {
    conversationId,
    shortId: conversationId.slice(0, 8),
    level,
    label,
    primaryReason,
    advice,
    updatedAt: now,
    metrics
  };
}

export function createHealthScanner({ brainRoot = resolveBrainRoot(), cacheTtlMs = 2500 } = {}) {
  const cache = new Map();
  return {
    scan(conversationId, { force = false } = {}) {
      const key = typeof conversationId === 'string' ? conversationId : '';
      const hit = cache.get(key);
      if (!force && hit && (Date.now() - hit.updatedAt) < cacheTtlMs) return hit;
      const result = scanConversationHealth(key, { brainRoot });
      cache.set(key, result);
      if (cache.size > 32) {
        const firstKey = cache.keys().next().value;
        if (firstKey !== undefined) cache.delete(firstKey);
      }
      return result;
    }
  };
}
