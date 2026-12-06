// @io-wall-ok clock timers filesystem process environment

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { enterDevOwner } from '@pkgs/dev-owner-server-ts/dev-owner-entry';
import { superviseDev } from '@pkgs/dev-owner-server-ts/dev-owner-supervisor';
import {
  appLink,
  type BootPhase,
  devLinks,
  devLogPath,
  formatBootTiming,
  storybookLink,
} from './dev-links';
import { resolveDevRepoRoot } from './dev-repo-root';
import { manifestPath } from './manifest';
import { parseStackOptions } from './stack-options';
import { readPlan, stackRootDir } from './stack-plan-file';
import { readServiceTimings } from './stack-services';

const TASK_SLOTS = 32;
const INSTANCE = 'dev';
const LINK_POLL_MS = 50;

function envMs(name: string): number | null {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

const launchStartMs = envMs('WORKSPACE_LAUNCH_START_MS') ?? Date.now();
const installMs = envMs('WORKSPACE_INSTALL_MS');
const prepMs = envMs('WORKSPACE_PREP_MS');
const stopMs = envMs('WORKSPACE_STOP_MS');

type ManifestSummary = {
  readonly webOrigin?: string;
  readonly startedAtMs?: number;
};

type StorybookSummary = {
  readonly status?: string;
  readonly pid?: number;
  readonly localUrl?: string;
  readonly durationMs?: number;
};

type LinkState = {
  product: string | null;
  storybook: string | null;
};

type LaunchState = {
  sinceMs: number;
  reused: boolean;
  ready: boolean;
  links: LinkState;
  productTiming: string | null;
  storybookTiming: string | null;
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
  const durationMs = numberProperty(value, 'durationMs');
  return {
    ...(status === undefined ? {} : { status }),
    ...(pid === undefined ? {} : { pid }),
    ...(localUrl === undefined ? {} : { localUrl }),
    ...(durationMs === undefined ? {} : { durationMs }),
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

function optionalPhase(
  label: string,
  ms: number | null | undefined
): readonly BootPhase[] {
  return ms !== undefined && ms !== null && ms > 0 ? [{ label, ms }] : [];
}

function readPlanServiceTimings(): Readonly<Record<string, number>> {
  try {
    return readServiceTimings(readPlan(repoRoot, INSTANCE));
  } catch {
    return {};
  }
}

function buildProductTiming(): string {
  const totalMs = Date.now() - launchStartMs;
  const serviceTimings = readPlanServiceTimings();
  const phases: BootPhase[] = [
    ...optionalPhase('install', installMs),
    ...optionalPhase('prep', prepMs),
    ...optionalPhase('stop', stopMs),
    ...optionalPhase('postgres', serviceTimings['postgres']),
    ...optionalPhase('api', serviceTimings['server']),
    ...optionalPhase('web', serviceTimings['web']),
  ];
  return formatBootTiming(totalMs, phases);
}

function buildStorybookTiming(summary: StorybookSummary | null): string {
  return formatBootTiming(
    Date.now() - launchStartMs,
    optionalPhase('storybook', summary?.durationMs)
  );
}

type LinkSlot = 'logs' | 'storybook' | 'product';

function createLinkPrinter(): { show(launch: LaunchState): void } {
  const printed = new Set<LinkSlot>();
  if (process.env['WORKSPACE_LAUNCH_LOG'] === logPath) printed.add('logs');
  return {
    show(launch) {
      const lines = devLinks({
        logPath,
        ...launch.links,
        productTiming: launch.productTiming,
        storybookTiming: launch.storybookTiming,
      });
      const entries: { readonly slot: LinkSlot; readonly line: string }[] = [
        { slot: 'logs', line: lines[0] },
        ...(launch.links.product
          ? [
              {
                slot: 'product' as const,
                line: lines[launch.links.storybook ? 2 : 1] ?? '',
              },
            ]
          : []),
        ...(launch.links.storybook
          ? [{ slot: 'storybook' as const, line: lines[1] ?? '' }]
          : []),
      ];
      for (const entry of entries) {
        if (!entry.line || printed.has(entry.slot)) continue;
        printed.add(entry.slot);
        process.stdout.write(`${entry.line}\n`);
      }
    },
  };
}

const linkPrinter = createLinkPrinter();

function captureLinkTimings(
  launch: LaunchState,
  product: string | null,
  storybook: string | null,
  storybookSummary: StorybookSummary | null
): void {
  if (launch.reused) return;
  if (product !== null && launch.productTiming === null) {
    launch.productTiming = buildProductTiming();
  }
  if (storybook !== null && launch.storybookTiming === null) {
    launch.storybookTiming = buildStorybookTiming(storybookSummary);
  }
}

function isLaunchReady(
  links: LinkState,
  manifest: ManifestSummary | null,
  sinceMs: number,
  withWeb: boolean
): boolean {
  if (!links.storybook) return false;
  if (manifest?.startedAtMs === undefined || manifest.startedAtMs < sinceMs) {
    return false;
  }
  return Boolean(links.product) || !withWeb;
}

function announce(launch: LaunchState, withWeb: boolean): void {
  if (launch.ready) return;
  const manifest = readManifestSummary(manifestPath(repoRoot, INSTANCE));
  const storybookSummary = readStorybookSummary(
    join(repoRoot, 'pkgs/ui-root-harness-ts/.cache/storybook-dev.json')
  );
  const product = appLink(manifest, launch.sinceMs);
  const storybook = storybookLink(storybookSummary, alive);
  captureLinkTimings(launch, product, storybook, storybookSummary);
  launch.links = { product, storybook };
  launch.ready = isLaunchReady(launch.links, manifest, launch.sinceMs, withWeb);
  linkPrinter.show(launch);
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
    reused: false,
    ready: false,
    links: { product: null, storybook: null },
    productTiming: null,
    storybookTiming: null,
  };
  linkPrinter.show(launch);
  const poll = setInterval(
    () => announce(launch, options.withWeb),
    LINK_POLL_MS
  );
  try {
    return await superviseDevTurbo(args, () => {
      launch.sinceMs = 0;
      launch.reused = true;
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
