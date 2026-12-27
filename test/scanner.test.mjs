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
