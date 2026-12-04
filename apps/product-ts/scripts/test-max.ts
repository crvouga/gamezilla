// @io-wall-ok timers network process environment
import { runSpecSuites } from './spec-suites';

process.env['HARNESS_MODE'] = 'real';
process.env['VITE_API_URL'] =
  process.env['VITE_API_URL'] ?? 'http://127.0.0.1:8787';
process.env['STATIC_WEB_PORT'] = process.env['STATIC_WEB_PORT'] ?? '5173';
process.env['HARNESS_WEB_ORIGIN'] =
  process.env['HARNESS_WEB_ORIGIN'] ?? 'http://127.0.0.1:5173';
process.env['HARNESS_WITH_DOM'] = '0';

const origin = process.env['HARNESS_WEB_ORIGIN'];
const pkgRoot = `${import.meta.dir}/..`;
const POLL_MS = 200;
const MAX_POLLS = 300;

async function isServing(url: string): Promise<boolean> {
  const response = await fetch(url).catch(() => null);
  return response !== null && (response.ok || response.status < 500);
}

async function waitForHttp(url: string): Promise<void> {
  for (let poll = 0; poll < MAX_POLLS; poll += 1) {
    if (await isServing(url)) return;
    await Bun.sleep(POLL_MS);
  }
  throw new Error(`timed out waiting for ${url}`);
}

async function runMaxSuites(): Promise<number> {
  const web = Bun.spawn(['bun', './scripts/serve-max-web.ts'], {
    cwd: pkgRoot,
    stdout: 'inherit',
    stderr: 'inherit',
    env: process.env,
  });
  try {
    await waitForHttp(origin);
    return await runSpecSuites(
      {
        ...process.env,
        HARNESS_PRELOAD: `${pkgRoot}/src/real-stack-preload.ts`,
      },
      process.argv.slice(2)
    );
  } finally {
    web.kill();
  }
}

process.exit(await runMaxSuites());
