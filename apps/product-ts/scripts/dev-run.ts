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

type ManifestSummary = {
  readonly webOrigin?: string;
  readonly startedAtMs?: number;
};

type StorybookSummary = {
  readonly status?: string;
  readonly pid?: number;
  readonly localUrl?: string;
};

type LinkState = {
  product: string | null;
  storybook: string | null;
};

type LaunchState = {
  sinceMs: number;
  ready: boolean;
  links: LinkState;
};

function readJsonFile(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function asObject(value: unknown): object | null {
  return typeof value === 'object' && value !== null ? value : null;
}

function stringProperty(value: object, key: string): string | undefined {
  if (!(key in value)) return undefined;
  const found: unknown = Reflect.get(value, key);
  return typeof found === 'string' ? found : undefined;
}

function numberProperty(value: object, key: string): number | undefined {
  if (!(key in value)) return undefined;
  const found: unknown = Reflect.get(value, key);
  return typeof found === 'number' ? found : undefined;
}

function readManifestSummary(path: string): ManifestSummary | null {
  const value = asObject(readJsonFile(path));
  if (value === null) return null;
  const webOrigin = stringProperty(value, 'webOrigin');
  const startedAtMs = numberProperty(value, 'startedAtMs');
  return {
    ...(webOrigin === undefined ? {} : { webOrigin }),
    ...(startedAtMs === undefined ? {} : { startedAtMs }),
  };
}

function readStorybookSummary(path: string): StorybookSummary | null {
  const value = asObject(readJsonFile(path));
  if (value === null) return null;
  const status = stringProperty(value, 'status');
  const pid = numberProperty(value, 'pid');
  const localUrl = stringProperty(value, 'localUrl');
  return {
    ...(status === undefined ? {} : { status }),
    ...(pid === undefined ? {} : { pid }),
    ...(localUrl === undefined ? {} : { localUrl }),
  };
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

function createLinkPrinter(): { show(links: LinkState): void } {
  const printed = new Set<string>();
  if (process.env['WORKSPACE_LAUNCH_LOG'] === logPath)
    printed.add(devLinks({ logPath, product: null, storybook: null })[0]);
  return {
    show(links) {
      for (const line of devLinks({ logPath, ...links })) {
        if (printed.has(line)) continue;
        printed.add(line);
        process.stdout.write(`${line}\n`);
      }
    },
  };
}

const linkPrinter = createLinkPrinter();

function announce(launch: LaunchState, withWeb: boolean): void {
  if (launch.ready) return;
  const manifest = readManifestSummary(manifestPath(repoRoot, INSTANCE));
  launch.links = {
    product: appLink(manifest, launch.sinceMs),
    storybook: storybookLink(
      readStorybookSummary(
        join(repoRoot, 'pkgs/ui-root-harness-ts/.cache/storybook-dev.json')
      ),
      alive
    ),
  };
  launch.ready = Boolean(
    launch.links.storybook &&
      manifest &&
      manifest.startedAtMs !== undefined &&
      manifest.startedAtMs >= launch.sinceMs &&
      (launch.links.product || !withWeb)
  );
  linkPrinter.show(launch.links);
}

function superviseDevTurbo(
  args: readonly string[],
  onReuse: () => void
): Promise<number> {
  return superviseDev(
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
        LOCALHOST_STACK_ARGS: JSON.stringify([...args, '--instance', INSTANCE]),
      },
      logPath,
      appendLog: process.env['WORKSPACE_LAUNCH_LOG'] === logPath,
      onReuse,
    }
  );
}

async function run(): Promise<number> {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  const options = parseStackOptions(args);
  await enterDevOwner(repoRoot, import.meta.filename, args);
  const launch: LaunchState = {
    sinceMs: Date.now(),
    ready: false,
    links: { product: null, storybook: null },
  };
  linkPrinter.show(launch.links);
  const poll = setInterval(
    () => announce(launch, options.withWeb),
    LINK_POLL_MS
  );
  try {
    return await superviseDevTurbo(args, () => {
      launch.sinceMs = 0;
      announce(launch, options.withWeb);
    });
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
