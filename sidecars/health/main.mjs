import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHealthScanner } from '../../lib/scanner.mjs';
import { startCdpBridge } from '../../lib/cdp-bridge.mjs';

if (typeof globalThis.WebSocket !== 'function' || typeof globalThis.fetch !== 'function') {
  console.error('[ptmod-health] Requires Node.js >= 22.4 with built-in WebSocket and fetch.');
  process.exit(1);
}

const here = dirname(fileURLToPath(import.meta.url));
const uiScriptPath = join(here, '..', '..', 'lib', 'overview-badge-ui.js');

const scanner = createHealthScanner();
const bridge = startCdpBridge({
  scanner,
  uiScriptPath,
  onLog: msg => console.log(`[ptmod-health] ${msg}`)
});

let exiting = false;
const shutdown = async () => {
  if (exiting) return;
  exiting = true;
  try {
    await bridge.stop();
  } finally {
    process.exit(0);
  }
};

process.on('SIGINT', () => { void shutdown(); });
process.on('SIGTERM', () => { void shutdown(); });
process.on('disconnect', () => { void shutdown(); });
