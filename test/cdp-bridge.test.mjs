import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractConvIdFromUrl, isAllowedCdpWsUrl, isHubPageUrl, isHubTarget } from '../lib/cdp-bridge.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('isAllowedCdpWsUrl accepts strictly validated loopback CDP endpoints only', () => {
  assert.equal(isAllowedCdpWsUrl('ws://127.0.0.1:5106/devtools/page/ABC_123', 5106), true);
  assert.equal(isAllowedCdpWsUrl('ws://localhost:5106/devtools/page/ABC_123', 5106), true);
  assert.equal(isAllowedCdpWsUrl('ws://127.0.0.1:9999/devtools/page/ABC_123', 5106), false);
  assert.equal(isAllowedCdpWsUrl('ws://evil.example:5106/devtools/page/ABC_123', 5106), false);
  assert.equal(isAllowedCdpWsUrl('ws://127.0.0.1:5106/devtools/page/ABC?x=1', 5106), false);
  assert.equal(isAllowedCdpWsUrl('wss://127.0.0.1:5106/devtools/page/ABC', 5106), false);
});

test('isHubPageUrl blocks auth pages and non-loopback origins', () => {
  assert.equal(isHubPageUrl('http://127.0.0.1:5106/c/9d5c30d7-5cc6-4776-a021-cad623383df8'), true);
  assert.equal(isHubPageUrl('http://127.0.0.1:5106/login'), false);
  assert.equal(isHubPageUrl('http://127.0.0.1:5106/onboarding'), false);
  assert.equal(isHubPageUrl('https://example.com/c/9d5c30d7-5cc6-4776-a021-cad623383df8'), false);
  assert.equal(isHubPageUrl('http://127.0.0.1:5106/c/9d5c30d7-5cc6-4776-a021-cad623383df8', 'http://127.0.0.1:9999'), false);
});

test('extractConvIdFromUrl and isHubTarget parse conversation targets accurately', () => {
  const cid = '9d5c30d7-5cc6-4776-a021-cad623383df8';
  assert.equal(extractConvIdFromUrl(`http://127.0.0.1:5106/c/${cid}`), cid);
  assert.equal(extractConvIdFromUrl('http://127.0.0.1:5106/powertools'), '');
  assert.equal(
    isHubTarget({
      type: 'page',
      title: 'Test - Antigravity',
      url: `http://127.0.0.1:5106/c/${cid}`,
      webSocketDebuggerUrl: 'ws://127.0.0.1:5106/devtools/page/TARGET1'
    }, 5106),
    true
  );
});

test('UI script uses zero unsafe DOM APIs (no innerHTML / outerHTML / insertAdjacentHTML / eval)', () => {
  const src = readFileSync(join(root, 'lib', 'overview-badge-ui.js'), 'utf8');
  assert.equal(/innerHTML|outerHTML|insertAdjacentHTML|\beval\s*\(/.test(src), false);
});
