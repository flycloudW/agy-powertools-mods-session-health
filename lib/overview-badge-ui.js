(() => {
  const VERSION = '2.2.0';
  const PLUGIN_ID = 'agy-powertools-mods-session-health';
  const ROOT_ATTR = 'data-ptmod-health-root';
  const STYLE_ID = 'ptmod-health-style';
  const HOST_BINDING = '__ptmodHealthHost';
  const CONV_URL_RE = /\/c\/([a-zA-Z0-9][a-zA-Z0-9_-]{7,127})(?:\/|$|\?|#)/;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  if (globalThis.__ptmodHealthRuntime?.dispose) {
    try { globalThis.__ptmodHealthRuntime.dispose(); } catch {}
  }

  const STYLE_CSS = `
[${ROOT_ATTR}="composer"]{display:inline-flex;align-items:center;flex-shrink:0;margin-left:2px;font-family:var(--font-sans,inherit)}
.ptmod-health-trigger{position:relative;z-index:2;pointer-events:auto;display:inline-flex;align-items:center;justify-content:center;gap:5px;height:28px;padding:0 8px;border:0;border-radius:8px;background:transparent;color:var(--muted-foreground,inherit);font-family:var(--font-sans,inherit);font-size:var(--text-sm,13px);font-weight:var(--agy-fw-normal,400);line-height:var(--text-sm--line-height,1.35);font-variant-numeric:tabular-nums;cursor:pointer;user-select:none;white-space:nowrap;transition:background-color 120ms ease,color 120ms ease,opacity 120ms ease}
.ptmod-health-trigger:hover,.ptmod-health-trigger[aria-expanded="true"]{background:color-mix(in srgb,var(--foreground,currentColor) 10%,transparent)}
.ptmod-health-trigger:focus-visible{outline:none;box-shadow:0 0 0 1.5px var(--border,rgba(128,128,128,.4))}
.ptmod-health-trigger[data-level="ok"]{color:var(--success,#22c55e)}
.ptmod-health-trigger[data-level="warn"]{color:var(--warning,#f59e0b)}
.ptmod-health-trigger[data-level="danger"]{color:var(--error,#ef4444)}
.ptmod-health-trigger[data-level="idle"]{color:var(--muted-foreground,inherit);opacity:.72}
.ptmod-health-ico-wrap{position:relative;display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;flex-shrink:0}
.ptmod-health-ico{display:block;width:15px;height:15px}
.ptmod-health-ring-arc{transition:stroke-dashoffset 220ms ease}
.ptmod-health-trigger[data-level="danger"] .ptmod-health-ico-wrap::after{content:"";position:absolute;inset:-2px;border-radius:999px;background:color-mix(in srgb,var(--error,#ef4444) 22%,transparent);animation:ptmod-health-pulse 1.8s ease-in-out infinite;pointer-events:none}
@keyframes ptmod-health-pulse{0%,100%{transform:scale(.95);opacity:.65}50%{transform:scale(1.25);opacity:.15}}
@container input-footer (max-width: 500px){
  .ptmod-health-trigger{width:28px;min-width:28px;padding-inline:0;gap:0}
  .ptmod-health-trigger .ptmod-health-label{display:none}
}
@container input-footer (max-width: 240px){
  [${ROOT_ATTR}="composer"]{display:none}
}
.ptmod-health-pop{position:fixed;z-index:2147483000;display:block;pointer-events:auto;width:298px;max-width:calc(100vw - 20px);max-height:80vh;overflow-y:auto;box-sizing:border-box;padding:12px 13px;border-radius:12px;background:color-mix(in srgb,var(--card,#18181b) 97%,var(--background,#09090b));border:1px solid color-mix(in srgb,var(--foreground,currentColor) 14%,var(--border,rgba(128,128,128,.22)));box-shadow:0 12px 32px rgba(0,0,0,.38),0 2px 6px rgba(0,0,0,.2);color:var(--foreground,#e4e4e7);font-family:var(--font-sans,inherit);font-size:12.5px;line-height:1.45;animation:ptmod-health-pop-up 120ms ease-out both}
.ptmod-health-pop[hidden]{display:none}
@keyframes ptmod-health-pop-up{from{opacity:0;transform:translateY(4px) scale(.98)}to{opacity:1;transform:none}}
.ptmod-health-phead{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--border,rgba(128,128,128,.16))}
.ptmod-health-ptitle{font-size:13px;font-weight:var(--agy-fw-semibold,600);color:var(--foreground,inherit)}
.ptmod-health-phead-r{display:inline-flex;align-items:center;gap:5px}
.ptmod-health-pbadge{display:inline-flex;align-items:center;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:var(--agy-fw-medium,500);font-variant-numeric:tabular-nums}
.ptmod-health-pbadge[data-level="ok"]{background:color-mix(in srgb,var(--success,#22c55e) 15%,transparent);color:var(--success,#22c55e)}
.ptmod-health-pbadge[data-level="warn"]{background:color-mix(in srgb,var(--warning,#f59e0b) 16%,transparent);color:var(--warning,#f59e0b)}
.ptmod-health-pbadge[data-level="danger"]{background:color-mix(in srgb,var(--error,#ef4444) 18%,transparent);color:var(--error,#ef4444)}
.ptmod-health-pbadge[data-level="idle"]{background:color-mix(in srgb,var(--foreground,currentColor) 8%,transparent);color:var(--muted-foreground,#9ca3af)}
.ptmod-health-refbtn{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--muted-foreground,currentColor);cursor:pointer;transition:background-color 110ms ease,color 110ms ease}
.ptmod-health-refbtn:hover{background:var(--secondary,color-mix(in srgb,var(--foreground,currentColor) 8%,transparent));color:var(--foreground,inherit)}
.ptmod-health-reason{margin-bottom:8px;padding:5px 8px;border-radius:7px;font-size:11.5px;font-weight:var(--agy-fw-medium,500);background:color-mix(in srgb,var(--foreground,currentColor) 5%,transparent);color:var(--muted-foreground,inherit)}
.ptmod-health-reason[hidden]{display:none}
.ptmod-health-reason[data-level="warn"]{background:color-mix(in srgb,var(--warning,#f59e0b) 12%,transparent);color:var(--warning,#f59e0b)}
.ptmod-health-reason[data-level="danger"]{background:color-mix(in srgb,var(--error,#ef4444) 13%,transparent);color:var(--error,#ef4444)}
.ptmod-health-rows{display:flex;flex-direction:column;gap:9px}
.ptmod-health-row{display:flex;flex-direction:column;gap:3px}
.ptmod-health-rtop{display:flex;align-items:center;justify-content:space-between;gap:6px}
.ptmod-health-rlabel{display:inline-flex;align-items:center;gap:5px;color:var(--muted-foreground,currentColor);font-size:12px}
.ptmod-health-rdot{width:6px;height:6px;border-radius:50%;flex-shrink:0}
.ptmod-health-rdot[data-level="ok"]{background:var(--success,#22c55e)}
.ptmod-health-rdot[data-level="warn"]{background:var(--warning,#f59e0b)}
.ptmod-health-rdot[data-level="danger"]{background:var(--error,#ef4444)}
.ptmod-health-rval{font-size:12.5px;font-weight:var(--agy-fw-semibold,600);font-variant-numeric:tabular-nums;color:var(--foreground,inherit)}
.ptmod-health-bar{height:4px;border-radius:999px;background:color-mix(in srgb,var(--foreground,currentColor) 10%,transparent);overflow:hidden}
.ptmod-health-fill{height:100%;border-radius:999px;transition:width 220ms ease}
.ptmod-health-fill[data-level="ok"]{background:var(--success,#22c55e)}
.ptmod-health-fill[data-level="warn"]{background:var(--warning,#f59e0b)}
.ptmod-health-fill[data-level="danger"]{background:var(--error,#ef4444)}
.ptmod-health-rsub{font-size:11px;color:var(--muted-foreground,currentColor);opacity:.86;font-variant-numeric:tabular-nums}
.ptmod-health-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:9px;padding-top:9px;border-top:1px dashed var(--border,rgba(128,128,128,.18))}
.ptmod-health-grid[hidden]{display:none}
.ptmod-health-tile{padding:6px 8px;border-radius:8px;background:color-mix(in srgb,var(--foreground,currentColor) 4%,transparent)}
.ptmod-health-tk{font-size:10.5px;color:var(--muted-foreground,currentColor);opacity:.82}
.ptmod-health-tv{font-size:12px;font-weight:var(--agy-fw-semibold,600);font-variant-numeric:tabular-nums;color:var(--foreground,inherit);margin-top:1px}
.ptmod-health-tv[data-warn="true"]{color:var(--warning,#f59e0b)}
.ptmod-health-ts{font-size:10.5px;color:var(--muted-foreground,currentColor);opacity:.82;margin-top:1px;font-variant-numeric:tabular-nums}
.ptmod-health-advice{margin-top:9px;padding:7px 9px;border-radius:8px;font-size:11.5px;line-height:1.45;background:color-mix(in srgb,var(--foreground,currentColor) 5%,transparent);color:var(--foreground,inherit)}
.ptmod-health-advice[data-level="warn"]{background:color-mix(in srgb,var(--warning,#f59e0b) 12%,transparent);color:color-mix(in srgb,var(--warning,#f59e0b) 78%,var(--foreground,inherit))}
.ptmod-health-advice[data-level="danger"]{background:color-mix(in srgb,var(--error,#ef4444) 13%,transparent);color:color-mix(in srgb,var(--error,#ef4444) 82%,var(--foreground,inherit))}
.ptmod-health-foot{display:flex;align-items:center;justify-content:space-between;margin-top:7px;font-size:10.5px;color:var(--muted-foreground,currentColor);opacity:.72}
@media(prefers-reduced-motion:reduce){.ptmod-health-trigger[data-level="danger"] .ptmod-health-ico-wrap::after,.ptmod-health-pop{animation:none}.ptmod-health-fill,.ptmod-health-ring-arc{transition:none}}
`;


  function svgIcon(paths, size = 14, sw = 1.85) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', String(sw));
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }

  function el(tag, attrs = null, children = []) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'className') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (v === true) node.setAttribute(k, '');
        else node.setAttribute(k, String(v));
      }
    }
    for (const child of Array.isArray(children) ? children : [children]) {
      if (child == null || child === false) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function fmtMB(mb) {
    const n = Number(mb) || 0;
    if (n >= 1024) return `${(n / 1024).toFixed(2)} GB`;
    if (n >= 100) return `${Math.round(n)} MB`;
    return `${n.toFixed(1)} MB`;
  }

  function fmtPillMB(mb) {
    const n = Number(mb) || 0;
    if (n >= 1024) return `${(n / 1024).toFixed(1)}G`;
    if (n >= 10) return `${Math.round(n)}M`;
    return `${n.toFixed(1)}M`;
  }

  function fmtTokens(tok) {
    const n = Number(tok) || 0;
    if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
    if (n >= 1000) return `${Math.round(n / 1000)}K`;
    return `${n}`;
  }

  function currentConvId() {
    const m = (location.pathname || '').match(CONV_URL_RE);
    return m ? m[1] : '';
  }

  function ensureStyle() {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }
    if (style.textContent !== STYLE_CSS) style.textContent = STYLE_CSS;
  }

  let disposed = false;
  let lastConvSent = '';
  let popOpen = false;
  let state = { conversationId: '', level: 'idle', label: '监测中', primaryReason: '', advice: '等待会话数据…', updatedAt: 0, metrics: null };

  function postToHost(msg) {
    const fn = globalThis[HOST_BINDING];
    if (disposed || typeof fn !== 'function') return;
    try { fn(JSON.stringify(msg)); } catch {}
  }

  function makeMetricRow(title) {
    const dot = el('span', { className: 'ptmod-health-rdot', 'data-level': 'ok' });
    const val = el('span', { className: 'ptmod-health-rval', text: '—' });
    const fill = el('div', { className: 'ptmod-health-fill', 'data-level': 'ok' });
    fill.style.width = '0%';
    const sub = el('div', { className: 'ptmod-health-rsub', text: '' });
    const row = el('div', { className: 'ptmod-health-row' }, [
      el('div', { className: 'ptmod-health-rtop' }, [
        el('span', { className: 'ptmod-health-rlabel' }, [dot, title]),
        val
      ]),
      el('div', { className: 'ptmod-health-bar' }, [fill]),
      sub
    ]);
    return { row, dot, val, fill, sub };
  }

  function makeTile(title) {
    const val = el('div', { className: 'ptmod-health-tv', text: '—' });
    const sub = el('div', { className: 'ptmod-health-ts', text: '' });
    const box = el('div', { className: 'ptmod-health-tile' }, [
      el('div', { className: 'ptmod-health-tk', text: title }),
      val,
      sub
    ]);
    return { box, val, sub };
  }


  const RING_R = 9.5;
  const RING_C = 2 * Math.PI * RING_R;

  function makeDynamicUploadRing() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '15');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'ptmod-health-ico');

    const track = document.createElementNS(SVG_NS, 'circle');
    track.setAttribute('cx', '12');
    track.setAttribute('cy', '12');
    track.setAttribute('r', String(RING_R));
    track.setAttribute('stroke-width', '2');
    track.setAttribute('opacity', '0.22');

    const arc = document.createElementNS(SVG_NS, 'circle');
    arc.setAttribute('cx', '12');
    arc.setAttribute('cy', '12');
    arc.setAttribute('r', String(RING_R));
    arc.setAttribute('stroke-width', '2.15');
    arc.setAttribute('stroke-dasharray', RING_C.toFixed(2));
    arc.setAttribute('stroke-dashoffset', (RING_C * 0.92).toFixed(2));
    arc.setAttribute('transform', 'rotate(-90 12 12)');
    arc.setAttribute('class', 'ptmod-health-ring-arc');

    for (const d of ['M12 15.6V8.6', 'M9.1 11.4 12 8.5l2.9 2.9']) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('stroke-width', '2');
      svg.appendChild(p);
    }
    svg.insertBefore(arc, svg.firstChild);
    svg.insertBefore(track, svg.firstChild);
    return { svg, arc };
  }

  const { svg: uploadSvg, arc: uploadRingArc } = makeDynamicUploadRing();
  const refreshSvg = svgIcon(['M21 12a9 9 0 1 1-2.64-6.36', 'M21 3v6h-6'], 12, 2);

  const pillText = el('span', { className: 'ptmod-health-label', text: '—' });
  const triggerBtn = el('button', {
    type: 'button',
    className: 'ptmod-health-trigger',
    'data-level': 'idle',
    'data-testid': 'ptmod-session-health-trigger',
    'aria-label': '会话估算上传负载',
    'data-pt-tip': '会话估算上传负载（点击查看详情）',
    'data-pt-tip-place': 'top',
    'aria-haspopup': 'dialog',
    'aria-expanded': 'false'
  }, [
    el('span', { className: 'ptmod-health-ico-wrap', 'aria-hidden': 'true' }, [uploadSvg]),
    pillText
  ]);

  const badgeRoot = el('span', {
    [ROOT_ATTR]: 'composer',
    'data-agy-ext-root': PLUGIN_ID,
    'data-ptmod-health-version': VERSION
  }, [triggerBtn]);

  const popBadge = el('span', { className: 'ptmod-health-pbadge', 'data-level': 'idle', text: '监测中' });
  const refreshBtn = el('button', {
    type: 'button',
    className: 'ptmod-health-refbtn',
    'aria-label': '立即刷新',
    title: '立即刷新',
    onClick: e => {
      e?.stopPropagation?.();
      const cid = currentConvId();
      lastConvSent = cid;
      postToHost({ type: 'refresh', conversationId: cid });
    }
  }, [refreshSvg]);

  const reasonEl = el('div', { className: 'ptmod-health-reason', 'data-level': 'idle', hidden: true });
  const rPerCall = makeMetricRow('当前单步估算上传');
  const rLastTurn = makeMetricRow('最近一轮估算 (Loop)');
  const rowsWrap = el('div', { className: 'ptmod-health-rows' }, [rPerCall.row, rLastTurn.row]);
  const tMedia = makeTile('活跃图片 & PDF');
  const tTotal = makeTile('累计估算 & 上下文');
  const gridEl = el('div', { className: 'ptmod-health-grid', hidden: true }, [tMedia.box, tTotal.box]);
  const adviceEl = el('div', { className: 'ptmod-health-advice', 'data-level': 'idle', text: '' });
  const footLeft = el('span', { text: '估算负载仅供参考 · Esc 关闭' });
  const footRight = el('span', { text: '' });

  const popEl = el('div', {
    className: 'ptmod-health-pop',
    [ROOT_ATTR]: 'popover',
    'data-agy-ext-root': PLUGIN_ID,
    role: 'dialog',
    'aria-label': '估算上传负载体检',
    hidden: true
  }, [
    el('div', { className: 'ptmod-health-phead' }, [
      el('span', { className: 'ptmod-health-ptitle', text: '估算上传负载体检' }),
      el('span', { className: 'ptmod-health-phead-r' }, [popBadge, refreshBtn])
    ]),
    reasonEl,
    rowsWrap,
    gridEl,
    adviceEl,
    el('div', { className: 'ptmod-health-foot' }, [footLeft, footRight])
  ]);

  function updateRow(r, level, pct, valText, subText) {
    r.dot.setAttribute('data-level', level);
    r.fill.setAttribute('data-level', level);
    r.fill.style.width = `${Math.max(4, Math.min(100, pct || 0))}%`;
    r.val.textContent = valText;
    r.sub.textContent = subText;
  }

  function render() {
    if (disposed) return;
    const lvl = state.level || 'idle';
    const m = state.metrics;
    triggerBtn.setAttribute('data-level', lvl);
    popBadge.setAttribute('data-level', lvl);
    adviceEl.setAttribute('data-level', lvl);
    reasonEl.setAttribute('data-level', lvl);
    pillText.textContent = m ? fmtPillMB(m.perCallMB) : '—';
    const ringPct = m ? Math.max(8, Math.min(100, m.perCallJudge.pct || 0)) : 8;
    uploadRingArc.setAttribute('stroke-dashoffset', (RING_C * (1 - ringPct / 100)).toFixed(2));
    triggerBtn.setAttribute('data-pt-tip', m
      ? (m.lastTurnCalls > 0
          ? `估算上传负载 · ${state.label}（单步约 ${fmtMB(m.perCallMB)} · 上轮 ${m.lastTurnCalls} 步约 ${fmtMB(m.lastTurnMB)}）`
          : `估算上传负载 · ${state.label}（约 ${fmtMB(m.perCallMB)}/步）`)
      : '估算上传负载');
    popBadge.textContent = m ? `${state.label} · 约 ${fmtMB(m.perCallMB)}/步` : (state.label || '无会话');
    reasonEl.hidden = !state.primaryReason;
    reasonEl.textContent = state.primaryReason || '';
    adviceEl.textContent = state.advice || '';
    rowsWrap.hidden = !m;
    gridEl.hidden = !m;

    if (m) {
      const imgMB = m.imagePerCallMB ?? m.mediaPerCallMB ?? 0;
      const pdfImgMB = m.pdfImagePerCallMB ?? 0;
      const pdfPages = m.activePdfImagePages ?? 0;
      const pdfTxtCount = m.activePdfTextReads ?? 0;
      const imgCount = m.activeImageCount ?? m.activeMediaCount ?? 0;
      const turnCalls = m.lastTurnCalls ?? 0;
      const turnMB = m.lastTurnMB ?? 0;
      const turnJudge = m.lastTurnJudge || { level: 'ok', pct: 8 };

      let splitSub = `文本 ${fmtMB(m.textPerCallMB)} (${m.textSharePct}%) · 图片 ${fmtMB(imgMB)} (${m.imageSharePct ?? m.mediaSharePct ?? 0}%)`;
      if (pdfPages > 0 || pdfImgMB > 0) {
        splitSub = `文本 ${fmtMB(m.textPerCallMB)} · 图片 ${fmtMB(imgMB)} · PDF页图 ${fmtMB(pdfImgMB)}`;
      } else if (pdfTxtCount > 0) {
        splitSub = `文本 ${fmtMB(m.textPerCallMB)} · 图片 ${fmtMB(imgMB)} · 纯文本PDF 0B`;
      }
      updateRow(rPerCall, m.perCallJudge.level, m.perCallJudge.pct, `约 ${fmtMB(m.perCallMB)} / 步`, splitSub);

      updateRow(
        rLastTurn, turnJudge.level, turnJudge.pct,
        turnCalls > 0 ? `约 ${fmtMB(turnMB)} · ${turnCalls} 步` : '暂无调用',
        `平均 ${m.callsPerTurn || 1} 步/轮 · 下轮预估 ≈ +${fmtMB(m.estNextTurnMB ?? m.perCallMB)}`
      );

      if (imgCount > 0 && pdfPages > 0) {
        tMedia.val.textContent = `${imgCount} 图 + ${pdfPages} 页PDF`;
      } else if (pdfPages > 0) {
        tMedia.val.textContent = `PDF页图 ${pdfPages} 页`;
      } else {
        tMedia.val.textContent = `${imgCount} 张图 · ${fmtMB(m.activeImageMB ?? m.activeMediaMB ?? 0)}`;
      }
      tMedia.val.setAttribute('data-warn', String(m.mediaJudge.level !== 'ok'));
      const mediaTags = [];
      if (pdfTxtCount > 0) mediaTags.push(`纯文本PDF ${pdfTxtCount}次`);
      if (m.compactedMediaCount > 0) mediaTags.push(`已压旧媒体 ${m.compactedMediaCount}`);
      if (!mediaTags.length) {
        mediaTags.push((imgCount > 0 || pdfPages > 0) ? `单步重传 ${fmtMB(m.mediaPerCallMB)}` : '无二进制重传包袱');
      }
      tMedia.sub.textContent = mediaTags.join(' · ');

      tTotal.val.textContent = `约 ${fmtMB(m.estTotalUpMB)}`;
      tTotal.val.setAttribute('data-warn', 'false');
      const ctxPart = m.lastTotalTok > 0 ? `${fmtTokens(m.lastTotalTok)} tok · 缓存 ${m.cacheHitPct}%` : `记录 ${fmtMB(m.transcriptMB)}`;
      const cmpPart = m.compactCount > 0 ? ` · 压${m.compactCount}次` : '';
      tTotal.sub.textContent = `${ctxPart}${cmpPart}`;

      const t = state.updatedAt ? new Date(state.updatedAt).toTimeString().slice(0, 8) : '';
      footRight.textContent = `${state.shortId || ''} · ${t}`;
    } else {
      footRight.textContent = '';
    }
  }


  function positionPopover() {
    if (!popOpen || popEl.hidden || !triggerBtn.isConnected) return;
    const rect = triggerBtn.getBoundingClientRect();
    const popW = popEl.offsetWidth || 298;
    const popH = popEl.offsetHeight || 260;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    let left = rect.right - popW;
    if (left < 10) left = Math.min(rect.left, Math.max(10, vw - popW - 10));
    if (left + popW > vw - 10) left = Math.max(10, vw - popW - 10);
    let top = rect.top - popH - 8;
    if (top < 10) top = Math.min(vh - popH - 10, rect.bottom + 8);
    popEl.style.left = `${Math.round(left)}px`;
    popEl.style.top = `${Math.round(Math.max(10, top))}px`;
  }

  function setPopOpen(next) {
    popOpen = Boolean(next);
    triggerBtn.setAttribute('aria-expanded', String(popOpen));
    if (popOpen) {
      if (!popEl.isConnected && document.body) document.body.appendChild(popEl);
      popEl.hidden = false;
      positionPopover();
      requestAnimationFrame(() => positionPopover());
      const cid = currentConvId();
      lastConvSent = cid;
      postToHost({ type: 'refresh', conversationId: cid });
    } else {
      popEl.hidden = true;
    }
  }

  triggerBtn.addEventListener('pointerdown', e => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
  });
  triggerBtn.addEventListener('mousedown', e => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
  });
  triggerBtn.addEventListener('click', e => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
    setPopOpen(!popOpen);
  });

  const onDocPointerDown = e => {
    if (!popOpen) return;
    if (triggerBtn.contains(e.target) || popEl.contains(e.target)) return;
    setPopOpen(false);
  };
  const onDocKeyDown = e => {
    if (popOpen && e.key === 'Escape') {
      e.stopPropagation();
      setPopOpen(false);
    }
  };
  document.addEventListener('pointerdown', onDocPointerDown, true);
  document.addEventListener('keydown', onDocKeyDown, true);

  function findMainComposerMount() {
    for (const model of document.querySelectorAll('[data-testid="model-selector-trigger"]')) {
      const card = model.closest('.surface-composer-card');
      if (!card) continue;
      if (card.closest('[data-testid="side-question-tab-conversation"],[data-testid="agy-inline-edit-host"],[data-agy-editor-slot]')) continue;
      let anchor = model;
      while (anchor.parentElement && getComputedStyle(anchor.parentElement).display !== 'flex') {
        anchor = anchor.parentElement;
      }
      const bar = anchor.parentElement;
      if (!bar) continue;
      const ring = bar.querySelector('[data-agy-powertools-root="ring"]');
      const afterNode = ring || anchor;
      return { bar, afterNode };
    }
    return null;
  }

  let mountRafId = 0;
  function syncMount() {
    mountRafId = 0;
    if (disposed) return;
    const cid = currentConvId();
    if (cid !== lastConvSent) {
      lastConvSent = cid;
      postToHost({ type: 'watch', conversationId: cid });
    }
    const target = cid ? findMainComposerMount() : null;
    if (!target) {
      if (badgeRoot.isConnected) badgeRoot.remove();
      if (popOpen) setPopOpen(false);
      return;
    }
    ensureStyle();
    const alreadyInPlace = badgeRoot.parentElement === target.bar && target.afterNode.nextSibling === badgeRoot;
    if (!alreadyInPlace) {
      target.bar.insertBefore(badgeRoot, target.afterNode.nextSibling || null);
    }
    if (popOpen) positionPopover();
  }

  const scheduleMount = () => {
    if (disposed || mountRafId) return;
    mountRafId = requestAnimationFrame(syncMount);
  };

  globalThis.__ptmodHealthReceive = next => {
    if (disposed || !next || typeof next !== 'object') return;
    state = next;
    render();
    scheduleMount();
  };

  const observer = new MutationObserver(muts => {
    if (disposed) return;
    for (const m of muts) {
      if (badgeRoot.contains(m.target) || popEl.contains(m.target)) continue;
      scheduleMount();
      break;
    }
  });
  observer.observe(document.body || document.documentElement, { childList: true, subtree: true });

  const onResize = () => { if (popOpen) positionPopover(); };
  window.addEventListener('resize', onResize, { passive: true });
  ensureStyle();
  render();
  syncMount();

  globalThis.__ptmodHealthRuntime = {
    version: VERSION,
    dispose() {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      document.removeEventListener('pointerdown', onDocPointerDown, true);
      document.removeEventListener('keydown', onDocKeyDown, true);
      window.removeEventListener('resize', onResize);
      if (mountRafId) { cancelAnimationFrame(mountRafId); mountRafId = 0; }
      badgeRoot.remove();
      popEl.remove();
      document.getElementById(STYLE_ID)?.remove();
      delete globalThis.__ptmodHealthReceive;
      delete globalThis.__ptmodHealthRuntime;
    }
  };
})();
