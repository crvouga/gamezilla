import { BROWSER_STARTUP_STAGES } from '@libs/app-env-client-ts/browser-identity';
import type { Timers } from '@pkgs/clock-shared-ts/types';

type StorageStartup = {
  readonly read: () => unknown;
  readonly stages: readonly string[];
};

type StorageEntries = AsyncIterable<
  readonly [string, { readonly kind: string }]
>;

type BrowserStorageEvidencePorts = {
  readonly pathname: string;
  readonly readIdentity: (key: string) => string | null;
  readonly startup: StorageStartup;
  readonly directories: () => Promise<StorageEntries>;
  readonly timers: Pick<Timers, 'setTimeout' | 'clearTimeout'>;
};

function identityValue(
  readIdentity: (key: string) => string | null,
  key: string
): string | null {
  try {
    const value = readIdentity(key);
    return value !== null &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
      ? value
      : null;
  } catch {
    return null;
  }
}

function pendingStartupStages(startup: StorageStartup): string[] {
  try {
    const diagnostic = startup.read();
    const line =
      typeof diagnostic === 'string'
        ? diagnostic
            .slice(0, 2048)
            .split('\n')
            .find((value) => value.startsWith('startup.pending='))
        : undefined;
    const pending = new Set(
      line?.slice('startup.pending='.length).split(',') ?? []
    );
    return startup.stages.filter((stage) => pending.has(stage));
  } catch {
    return [];
  }
}

async function scanDatabaseNames(
  entries: StorageEntries,
  databases: string[],
  isStopped: () => boolean
): Promise<void> {
  let scanned = 0;
  for await (const [name, entry] of entries) {
    if (isStopped()) return;
    if (entry.kind === 'directory' && /^user_[a-f0-9]{12}$/.test(name))
      databases.push(name);
    if (++scanned >= 32 || databases.length >= 8) break;
  }
}

async function collectStorageDirectories(
  directories: () => Promise<StorageEntries>,
  databases: string[],
  isStopped: () => boolean
): Promise<boolean> {
  try {
    await scanDatabaseNames(await directories(), databases, isStopped);
    return !isStopped();
  } catch {
    return false;
  }
}

function storageDeadline(
  timers: Pick<Timers, 'setTimeout'>,
  expire: () => void
): { readonly deadline: Promise<void>; readonly timer: unknown } {
  let timer: unknown;
  const deadline = new Promise<void>((resolve) => {
    timer = timers.setTimeout(() => {
      expire();
      resolve();
    }, 1_000);
  });
  return { deadline, timer };
}

export async function captureBrowserStorageEvidence(
  ports: BrowserStorageEvidencePorts
): Promise<string> {
  const databases: string[] = [];
  const state = {
    pathname: ports.pathname.slice(0, 256),
    accountId: identityValue(ports.readIdentity, 'lastLocalAccountId'),
    deviceId: identityValue(ports.readIdentity, 'deviceId'),
    databases,
    opfs: 'unavailable',
    pendingStartup: pendingStartupStages(ports.startup),
  };
  let stopped = false;
  const { deadline, timer } = storageDeadline(ports.timers, () => {
    stopped = true;
    state.opfs = 'timeout';
  });
  const collect = async (): Promise<void> => {
    const complete = await collectStorageDirectories(
      ports.directories,
      databases,
      () => stopped
    );
    if (complete) state.opfs = 'available';
  };
  try {
    await Promise.race([collect(), deadline]);
    return JSON.stringify(state);
  } finally {
    stopped = true;
    ports.timers.clearTimeout(timer);
  }
}

const BROWSER_STORAGE_FUNCTIONS = [
  identityValue,
  pendingStartupStages,
  scanDatabaseNames,
  collectStorageDirectories,
  storageDeadline,
  captureBrowserStorageEvidence,
];

const BROWSER_STORAGE_SOURCE = BROWSER_STORAGE_FUNCTIONS.map((fn) =>
  fn.toString()
).join('\n');

export const BROWSER_FAILURE_STORAGE = `(() => {
${BROWSER_STORAGE_SOURCE}
return captureBrowserStorageEvidence({
  pathname: location.pathname,
  readIdentity: key => localStorage.getItem(key),
  startup: { read: () => globalThis.__obs?.(), stages: ${JSON.stringify(BROWSER_STARTUP_STAGES)} },
  directories: async () => {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle('sqlite-web', { create: false });
    return directory.entries();
  },
  timers: { setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms), clearTimeout: id => globalThis.clearTimeout(id) }
});
})()`;

export async function readBrowserStorageEvidence(
  evaluate: (script: string) => Promise<unknown>,
  timers: Pick<Timers, 'setTimeout' | 'clearTimeout'>
): Promise<string> {
  let timer: unknown;
  const timeout = new Promise<string>((resolve) => {
    timer = timers.setTimeout(() => resolve('timeout'), 1_500);
  });
  try {
    return await Promise.race([
      evaluate(BROWSER_FAILURE_STORAGE).then(
        (value) =>
          typeof value === 'string' ? value.slice(0, 2_000) : 'unavailable',
        () => 'unavailable'
      ),
      timeout,
    ]);
  } catch {
    return 'unavailable';
  } finally {
    timers.clearTimeout(timer);
  }
}

export function browserFailureSummary(html: string): string {
  const controls =
    html.match(/<[^>]*data-testid="multiplayer-[^"]+"[^>]*>/g) ?? [];
  const omit = /multiplayer-(?:board-|rating-|time-control-)/;
  const state = controls
    .filter((tag) => !omit.test(tag))
    .map((tag) =>
      tag.match(
        /data-(?:testid|game-id|outcome|revision|reason|phase|can-move|board-takes-moves)="[^"]*"/g
      )
    );
  const waiting = html
    .match(/data-testid="multiplayer-waiting"[^>]*>([\s\S]*?)<\/p>/)?.[1]
    ?.replace(/<[^>]*>/g, ' ');
  return JSON.stringify({
    screen: html.match(/data-screen="([^"]+)"/)?.[1],
    controls: state,
    waiting,
    text: html
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(-2000),
  });
}

export const BROWSER_FAILURE_LAYOUT = `(() => {
  const describe = el => el && ({ tag: el.tagName, component: el.dataset.component, testid: el.dataset.testid });
  return JSON.stringify({ visibility: document.visibilityState, width: innerWidth, height: innerHeight,
    controls: Array.from(document.querySelectorAll('[data-testid="multiplayer-find"]')).map(el => {
      const rect = el.getBoundingClientRect();
      const parents = [];
      for (let p = el; p !== null; p = p.parentElement) {
        const style = getComputedStyle(p);
        parents.push({ ...describe(p), rect: p.getBoundingClientRect().toJSON(), scrollTop: p.scrollTop,
          scrollHeight: p.scrollHeight, clientHeight: p.clientHeight, overflow: style.overflowY, position: style.position, opacity: style.opacity });
      }
      return { rect: rect.toJSON(), disabled: el.disabled, parents,
        hit: describe(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)) };
    }) });
})()`;

export function browserFailureLog(
  details: readonly string[],
  summaries: readonly string[]
): string {
  return [...details, ...summaries].join('\n');
}
