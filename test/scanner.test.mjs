import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanConversationHealth } from '../lib/scanner.mjs';

function makeTmpBrain() {
  return mkdtempSync(join(tmpdir(), 'ptmod-health-test-'));
}

test('rejects invalid or path-traversal conversation IDs', () => {
  assert.equal(scanConversationHealth('').level, 'idle');
  assert.equal(scanConversationHealth('../etc/passwd').level, 'idle');
  assert.equal(scanConversationHealth('short').level, 'idle');
});

test('pure-text session stays green with accurate cache hit rate', () => {
  const brain = makeTmpBrain();
  try {
    const cid = 'aaaaaaaa-1111-2222-3333-444444444444';
    const logs = join(brain, cid, '.system_generated', 'logs');
    mkdirSync(logs, { recursive: true });
    const lines = [
      JSON.stringify({ step_index: 0, type: 'USER_INPUT', created_at: '2026-12-27T10:00:00Z' }),
      JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', input_tokens: 2000, cache_read_tokens: 198000, created_at: '2026-12-27T10:00:05Z' })
    ];
    writeFileSync(join(logs, 'transcript.jsonl'), lines.join('\n') + '\n', 'utf8');

    const res = scanConversationHealth(cid, { brainRoot: brain });
    assert.equal(res.level, 'ok');
    assert.equal(res.metrics.lastTotalTok, 200000);
    assert.equal(res.metrics.cacheHitPct, 99);
    assert.equal(res.metrics.activeMediaCount, 0);
    assert.ok(res.metrics.perCallMB > 0.5 && res.metrics.perCallMB < 2.0);
  } finally {
    rmSync(brain, { recursive: true, force: true });
  }
});

test('heavy active media triggers red overload and /compact resets active media burden', () => {
  const brain = makeTmpBrain();
  try {
    const cid = 'bbbbbbbb-1111-2222-3333-444444444444';
    const convDir = join(brain, cid);
    const logs = join(convDir, '.system_generated', 'logs');
    const media = join(convDir, '.tempmediaStorage');
    mkdirSync(logs, { recursive: true });
    mkdirSync(media, { recursive: true });

    const imgPath = join(media, 'heavy.png');
    writeFileSync(imgPath, Buffer.alloc(7 * 1024 * 1024));
    const tBefore = new Date('2026-12-27T10:00:00Z');
    utimesSync(imgPath, tBefore, tBefore);

    const beforeLines = [
      JSON.stringify({ step_index: 0, type: 'USER_INPUT', created_at: '2026-12-27T10:00:00Z' }),
      JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', input_tokens: 10000, cache_read_tokens: 290000, created_at: '2026-12-27T10:01:00Z' })
    ];
    writeFileSync(join(logs, 'transcript.jsonl'), beforeLines.join('\n') + '\n', 'utf8');

    const heavy = scanConversationHealth(cid, { brainRoot: brain });
    assert.equal(heavy.level, 'danger');
    assert.equal(heavy.metrics.activeMediaCount, 1);
    assert.ok(heavy.metrics.mediaPerCallMB >= 9.0);

    // Simulate /compact token drop at 10:05:00Z
    const afterLines = [
      ...beforeLines,
      JSON.stringify({ step_index: 2, type: 'PLANNER_RESPONSE', input_tokens: 5000, cache_read_tokens: 25000, created_at: '2026-12-27T10:05:00Z' })
    ];
    writeFileSync(join(logs, 'transcript.jsonl'), afterLines.join('\n') + '\n', 'utf8');

    const compacted = scanConversationHealth(cid, { brainRoot: brain });
    assert.equal(compacted.metrics.compactCount, 1);
    assert.equal(compacted.metrics.activeMediaCount, 0);
    assert.equal(compacted.metrics.compactedMediaCount, 1);
    assert.equal(compacted.level, 'ok');
  } finally {
    rmSync(brain, { recursive: true, force: true });
  }
});


test('distinguishes PDF page_text (0 binary re-upload) from PDF page_image and ignores full cached PDF file size', () => {
  const brain = makeTmpBrain();
  try {
    const cid = 'cccccccc-1111-2222-3333-444444444444';
    const convDir = join(brain, cid);
    const logs = join(convDir, '.system_generated', 'logs');
    const media = join(convDir, '.tempmediaStorage');
    mkdirSync(logs, { recursive: true });
    mkdirSync(media, { recursive: true });

    // Local 15 MB PDF cache copied by read_file into .tempmediaStorage
    const pdfPath = join(media, 'thesis.pdf');
    writeFileSync(pdfPath, Buffer.alloc(15 * 1024 * 1024));

    const textOnlyLines = [
      JSON.stringify({ step_index: 0, type: 'USER_INPUT', created_at: '2026-12-27T11:00:00Z' }),
      JSON.stringify({
        step_index: 1,
        type: 'GENERIC',
        created_at: '2026-12-27T11:00:02Z',
        content: 'Showing pages 1–10.\nShowing binary file of type application/pdf (StartPage=1, EndPage=10, MediaResolution=medium, ContentLayers=[page_text])',
        media: [{ mime_type: 'application/pdf', uri: pdfPath }]
      }),
      JSON.stringify({ step_index: 2, type: 'PLANNER_RESPONSE', input_tokens: 18000, cache_read_tokens: 82000, created_at: '2026-12-27T11:00:05Z' })
    ];
    writeFileSync(join(logs, 'transcript.jsonl'), textOnlyLines.join('\n') + '\n', 'utf8');

    const textRes = scanConversationHealth(cid, { brainRoot: brain });
    assert.equal(textRes.level, 'ok');
    assert.equal(textRes.metrics.activePdfTextReads, 1);
    assert.equal(textRes.metrics.pdfImagePerCallMB, 0);
    assert.equal(textRes.metrics.mediaPerCallMB, 0);
    assert.ok(textRes.metrics.perCallMB < 1.0);

    // Now read 10 pages via ContentLayers=[page_image], MediaResolution=high (~300KB/page * 10 * 1.33 ≈ 3.9 MB)
    const pageImgLines = [
      ...textOnlyLines,
      JSON.stringify({
        step_index: 3,
        type: 'GENERIC',
        created_at: '2026-12-27T11:01:00Z',
        content: 'Showing pages 1–10.\nShowing binary file of type application/pdf (StartPage=1, EndPage=10, MediaResolution=high, ContentLayers=[page_image])',
        media: [{ mime_type: 'application/pdf', uri: pdfPath }]
      }),
      JSON.stringify({ step_index: 4, type: 'PLANNER_RESPONSE', input_tokens: 12000, cache_read_tokens: 100000, created_at: '2026-12-27T11:01:05Z' })
    ];
    writeFileSync(join(logs, 'transcript.jsonl'), pageImgLines.join('\n') + '\n', 'utf8');

    const imgRes = scanConversationHealth(cid, { brainRoot: brain });
    assert.equal(imgRes.level, 'warn');
    assert.equal(imgRes.metrics.activePdfImagePages, 10);
    assert.ok(imgRes.metrics.pdfImagePerCallMB >= 3.5 && imgRes.metrics.pdfImagePerCallMB <= 4.5);
    assert.equal(imgRes.metrics.lastTurnCalls, 2);
  } finally {
    rmSync(brain, { recursive: true, force: true });
  }
});

test('high historical cumulative upload never locks badge in red after /compact restores light real-time load', () => {
  const brain = makeTmpBrain();
  try {
    const cid = 'dddddddd-1111-2222-3333-444444444444';
    const logs = join(brain, cid, '.system_generated', 'logs');
    mkdirSync(logs, { recursive: true });

    const lines = [JSON.stringify({ step_index: 0, type: 'USER_INPUT', created_at: '2026-12-27T08:00:00Z' })];
    // 250 heavy steps (~2.8 MB each => ~700 MB cumulative > 600 MB danger threshold)
    for (let i = 1; i <= 250; i++) {
      lines.push(JSON.stringify({
        step_index: i,
        type: 'PLANNER_RESPONSE',
        input_tokens: 5000,
        cache_read_tokens: 515000,
        created_at: '2026-12-27T09:00:00Z'
      }));
    }
    // New turn after /compact drops context to 45K tokens (~0.2-0.3 MB/step)
    lines.push(JSON.stringify({ step_index: 251, type: 'USER_INPUT', created_at: '2026-12-27T10:00:00Z' }));
    lines.push(JSON.stringify({ step_index: 252, type: 'PLANNER_RESPONSE', input_tokens: 40000, cache_read_tokens: 0, created_at: '2026-12-27T10:00:05Z' }));
    lines.push(JSON.stringify({ step_index: 253, type: 'PLANNER_RESPONSE', input_tokens: 3000, cache_read_tokens: 40000, created_at: '2026-12-27T10:00:12Z' }));
    writeFileSync(join(logs, 'transcript.jsonl'), lines.join('\n') + '\n', 'utf8');

    const res = scanConversationHealth(cid, { brainRoot: brain });
    assert.ok(res.metrics.estTotalUpMB >= 650);
    assert.ok(res.metrics.perCallMB <= 0.5);
    assert.equal(res.metrics.lastTurnCalls, 2);
    assert.equal(res.level, 'ok');
  } finally {
    rmSync(brain, { recursive: true, force: true });
  }
});
