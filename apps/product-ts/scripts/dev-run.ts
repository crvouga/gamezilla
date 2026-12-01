// @io-wall-ok clock timers filesystem process environment

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { enterDevOwner } from '@pkgs/dev-owner-server-ts/dev-owner-entry';
import { superviseDev } from '@pkgs/dev-owner-server-ts/dev-owner-supervisor';
import { appLink, devLinks, devLogPath, storybookLink } from './dev-links';
import { resolveDevRepoRoot } from './dev-repo-root';
import { manifestPath } from './manifest';
import { parseStackOptions } from './stack-options';
import { stackRootDir } from './stack-plan-file';

const TASK_SLOTS = 32;
const INSTANCE = 'dev';
const LINK_POLL_MS = 250;

function record<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return null;
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const repoRoot = resolveDevRepoRoot(import.meta.dir, existsSync);
mkdirSync(stackRootDir(repoRoot), { recursive: true });
const logPath = devLogPath(stackRootDir(repoRoot));
const printed = new Set<string>();
if (process.env['WORKSPACE_LAUNCH_LOG'] === logPath)
  printed.add(devLinks({ logPath, product: null, storybook: null })[0]);
let product: string | null = null;
let storybook: string | null = null;

function show(): void {
  for (const line of devLinks({ logPath, product, storybook })) {
    if (printed.has(line)) continue;
    printed.add(line);
    process.stdout.write(`${line}\n`);
  }
}

async function run(): Promise<number> {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  const options = parseStackOptions(args);
  await enterDevOwner(repoRoot, import.meta.filename, args);
  let sinceMs = Date.now();
  let ready = false;
  function announce(): void {
    if (ready) return;
    const manifest = record<{ webOrigin: string | null; startedAtMs: number }>(
      manifestPath(repoRoot, INSTANCE)
    );
    product = appLink(manifest, sinceMs);
    storybook = storybookLink(
      record(
        join(repoRoot, 'pkgs/ui-root-harness-ts/.cache/storybook-dev.json')
      ),
      alive
    );
    ready = Boolean(
      storybook &&
        manifest &&
        manifest.startedAtMs >= sinceMs &&
        (product || !options.withWeb)
    );
    show();
  }
  show();
  const poll = setInterval(announce, LINK_POLL_MS);
  try {
    return await superviseDev(
      repoRoot,
      join(repoRoot, 'node_modules/.bin/turbo'),
      [
        'run',
        '@apps/product-ts#dev',
        '--continue=never',
        '--env-mode=loose',
        `--concurrency=${String(TASK_SLOTS)}`,
        '--ui=stream',
        '--log-prefix=task',
      ],
      {
        env: {
          DEV_OWNER_PORTS: '1',
          LOCALHOST_STACK_ARGS: JSON.stringify([
            ...args,
            '--instance',
            INSTANCE,
          ]),
        },
        logPath,
        appendLog: process.env['WORKSPACE_LAUNCH_LOG'] === logPath,
        onReuse: () => {
          sinceMs = 0;
          announce();
        },
      }
    );
  } finally {
    clearInterval(poll);
  }
}

try {
  process.exitCode = await run();
} catch (error) {
  appendFileSync(
    logPath,
    `${error instanceof Error ? error.stack : String(error)}\n`
  );
  process.exitCode = 1;
}
if (process.exitCode) {
  process.stdout.write(`Failed (${String(process.exitCode)}). See Logs.\n`);
}
