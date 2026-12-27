import { closeSync, existsSync, lstatSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const CONV_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const MB = 1024 * 1024;
const MAX_FULL_PARSE_BYTES = 16 * MB;
const TAIL_READ_BYTES = 512 * 1024;

// Calibrated real upload payload factor (~5.6 bytes/token over HTTP/2 requests)
export const BYTES_PER_TOKEN = 5.6;
export const THRESHOLDS = {
  perCallMB: { warn: 3.0, danger: 8.0 },
  estTotalUpMB: { warn: 250, danger: 600 },
  mediaMB: { warn: 2.5, danger: 6.5 }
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

function scanMediaDir(dirPath, activeSinceMs, deadlineMs) {
  let diskCount = 0, diskBytes = 0, activeCount = 0, activeBytes = 0;
  if (!dirPath || !existsSync(dirPath)) return { diskCount, diskBytes, activeCount, activeBytes };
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
      } else if (ent.isFile()) {
        try {
          const st = lstatSync(full);
          if (!st.isSymbolicLink() && st.isFile()) {
            diskCount += 1;
            diskBytes += st.size;
            if (!activeSinceMs || st.mtimeMs >= activeSinceMs) {
              activeCount += 1;
              activeBytes += st.size;
            }
          }
        } catch {}
      }
    }
  }
  return { diskCount, diskBytes, activeCount, activeBytes };
}

function inspectTranscript(logsDir) {
  const compactPath = join(logsDir, 'transcript.jsonl');
  const fullPath = join(logsDir, 'transcript_full.jsonl');
  let compactBytes = 0, fullBytes = 0;
  try { compactBytes = statSync(compactPath).size; } catch {}
  try { fullBytes = statSync(fullPath).size; } catch {}

  const target = compactBytes > 0 ? compactPath : (fullBytes > 0 ? fullPath : '');
  const targetSize = compactBytes > 0 ? compactBytes : fullBytes;
  const tailOnly = targetSize > MAX_FULL_PARSE_BYTES;

  let steps = 0, userTurns = 0, modelCalls = 0;
  let lastNewTok = 0, lastCacheTok = 0, lastTotalTok = 0, prevTotalTok = 0;
  let sumTotalTok = 0, compactCount = 0, compactAtMs = 0;

  if (target) {
    const text = tailOnly ? readTailText(target, targetSize, TAIL_READ_BYTES) : (() => {
      try { return readFileSync(target, 'utf8'); } catch { return ''; }
    })();
    for (const raw of text.split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      steps += 1;
      if (line.includes('"USER_INPUT"')) userTurns += 1;
      const sm = line.match(/"step_index"\s*:\s*(\d+)/);
      if (sm) {
        const idx = Number.parseInt(sm[1], 10) + 1;
        if (idx > steps) steps = idx;
      }
      if (line.includes('"PLANNER_RESPONSE"')) {
        modelCalls += 1;
        const mi = line.match(/"input_tokens"\s*:\s*(\d+)/);
        const mc = line.match(/"cache_read_tokens"\s*:\s*(\d+)/);
        const it = mi ? Number.parseInt(mi[1], 10) || 0 : 0;
        const cr = mc ? Number.parseInt(mc[1], 10) || 0 : 0;
        const tot = it + cr;
        if (tot > 0) {
          if (prevTotalTok >= 60000 && tot < prevTotalTok * 0.6 && (prevTotalTok - tot) >= 40000) {
            compactCount += 1;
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
          sumTotalTok += tot;
        }
      }
    }
    if (tailOnly && targetSize > TAIL_READ_BYTES) {
      const scale = targetSize / TAIL_READ_BYTES;
      modelCalls = Math.round(modelCalls * scale);
      userTurns = Math.max(1, Math.round(userTurns * scale));
      sumTotalTok = Math.round(sumTotalTok * scale);
    }
  }

  const cacheHitPct = lastTotalTok > 0 ? round1((lastCacheTok / lastTotalTok) * 100) : 0;
  return {
    steps, userTurns, modelCalls, lastNewTok, lastCacheTok, lastTotalTok,
    cacheHitPct, sumTotalTok, compactCount, compactAtMs, compactBytes, fullBytes, tailOnly
  };
}


function maxLevel(a, b) {
  const rank = { idle: 0, ok: 1, warn: 2, danger: 3 };
  return (rank[b] || 0) > (rank[a] || 0) ? b : a;
}

function judgeOne(value, warn, danger) {
  const pct = clampPct(value, danger);
  const level = value >= danger ? 'danger' : (value >= warn ? 'warn' : 'ok');
  return { level, pct };
}

function buildDiagnosis(level, m) {
  const mediaShare = m.perCallMB > 0 ? Math.round((m.mediaPerCallMB / m.perCallMB) * 100) : 0;
  if (level === 'ok') {
    const reason = m.cacheDropped
      ? `刚发生缓存未命中（${m.cacheHitPct}%），但上传体量仍轻`
      : (m.lastTotalTok > 0 ? `负载轻 · 缓存命中 ${m.cacheHitPct}%` : '会话刚起步，负载很轻');
    return {
      primaryReason: reason,
      advice: '单轮上传很轻，安心留在当前对话吃满 Prompt Cache。'
    };
  }
  if (mediaShare >= 50 && m.activeMediaMB >= 1.5) {
    return {
      primaryReason: `主因：活跃图片/PDF 占单轮上传 ${mediaShare}%（${m.activeMediaMB} MB）`,
      advice: level === 'danger'
        ? '历史图片每轮都在 Base64 重传！建议把结论存为纯文字后新开会话，或立刻 /compact。'
        : '活跃媒体已拉高单轮上传，看图结束后建议 /compact 或派子代理隔离后续看图。'
    };
  }
  if (m.perCallJudge.level !== 'ok') {
    const kTok = Math.round(m.lastTotalTok / 1000);
    return {
      primaryReason: `主因：上下文已达 ${kTok}K tok（单轮约 ${m.perCallMB} MB）`,
      advice: level === 'danger'
        ? '单轮上传过重且易断流，建议立刻输入 /compact 原地压缩上下文。'
        : '纯文字上下文已较长，阶段任务完成后建议 /compact 瘦身以节省流量。'
    };
  }
  return {
    primaryReason: `主因：本会话累计已上传约 ${m.estTotalUpMB} MB（${m.modelCalls} 次调用）`,
    advice: '累计上传偏高，建议合并指令减少串行调用，或阶段结束后 /compact。'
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
      advice: '进入任意对话后自动监测每轮真实上传与缓存命中率。',
      updatedAt: now,
      metrics: null
    };
  }

  const convDir = join(brainRoot, conversationId);
  const sysDir = join(convDir, '.system_generated');
  const logsDir = join(sysDir, 'logs');
  const deadline = now + 800;

  const tr = inspectTranscript(logsDir);
  let stepDirs = 0;
  try {
    const stepsPath = join(sysDir, 'steps');
    if (existsSync(stepsPath)) stepDirs = readdirSync(stepsPath).length;
  } catch {}
  const effectiveSteps = Math.max(tr.steps, stepDirs);
  const effectiveCalls = Math.max(tr.modelCalls, Math.round(effectiveSteps / 2));

  let activeMediaCount = 0, activeMediaBytes = 0, diskMediaCount = 0, diskMediaBytes = 0;
  for (const sub of ['.tempmediaStorage', '.user_uploaded', 'browser_evidence']) {
    const r = scanMediaDir(join(convDir, sub), tr.compactAtMs, deadline);
    activeMediaCount += r.activeCount;
    activeMediaBytes += r.activeBytes;
    diskMediaCount += r.diskCount;
    diskMediaBytes += r.diskBytes;
  }

  const activeMediaMB = round1(activeMediaBytes / MB);
  const diskMediaMB = round1(diskMediaBytes / MB);
  const mediaPerCallMB = round1((activeMediaBytes * 1.33) / MB);

  const textPerCallBytes = tr.lastTotalTok > 0
    ? tr.lastTotalTok * BYTES_PER_TOKEN
    : Math.max(tr.compactBytes * 1.1, tr.fullBytes * 0.5);
  const textPerCallMB = round1(textPerCallBytes / MB);
  const perCallMB = round1(textPerCallMB + mediaPerCallMB);

  const estTextTotalMB = tr.sumTotalTok > 0
    ? (tr.sumTotalTok * BYTES_PER_TOKEN) / MB
    : (textPerCallMB * effectiveCalls * 0.5);
  const estMediaTotalMB = diskMediaBytes > 0
    ? ((diskMediaBytes * 1.33) / MB) * Math.min(Math.max(effectiveCalls, 1), 200) * 0.35
    : 0;
  const estTotalUpMB = round1(estTextTotalMB + estMediaTotalMB);
  const next20CallsMB = round1(perCallMB * 20);

  const perCallJudge = judgeOne(perCallMB, THRESHOLDS.perCallMB.warn, THRESHOLDS.perCallMB.danger);
  const totalUpJudge = judgeOne(estTotalUpMB, THRESHOLDS.estTotalUpMB.warn, THRESHOLDS.estTotalUpMB.danger);
  const mediaJudge = judgeOne(activeMediaMB, THRESHOLDS.mediaMB.warn, THRESHOLDS.mediaMB.danger);

  const level = maxLevel(perCallJudge.level, totalUpJudge.level);
  const label = level === 'danger' ? '过载' : (level === 'warn' ? '偏重' : '正常');
  const cacheDropped = tr.modelCalls >= 2 && tr.lastTotalTok >= 20000 && tr.cacheHitPct < 50;
  const callsPerTurn = tr.userTurns > 0 ? round1(tr.modelCalls / tr.userTurns) : 0;

  const metrics = {
    perCallMB,
    textPerCallMB,
    mediaPerCallMB,
    textSharePct: perCallMB > 0 ? Math.round((textPerCallMB / perCallMB) * 100) : 100,
    mediaSharePct: perCallMB > 0 ? Math.round((mediaPerCallMB / perCallMB) * 100) : 0,
    perCallJudge,
    estTotalUpMB,
    next20CallsMB,
    totalUpJudge,
    activeMediaCount,
    activeMediaMB,
    diskMediaCount,
    diskMediaMB,
    compactedMediaCount: Math.max(0, diskMediaCount - activeMediaCount),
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
