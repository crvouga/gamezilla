// @io-wall-ok dynamic
export type AmbientTrap = {
  readonly attempts: () => readonly string[];
  readonly release: () => void;
  readonly [Symbol.dispose]: () => void;
};

export class AmbientAccessError extends Error {
  readonly api: string;

  constructor(api: string) {
    super(
      `${api} was called while ambient access is trapped: take the instant, seed or id as an explicit input (see docs/DETERMINISM.md)`
    );
    this.name = 'AmbientAccessError';
    this.api = api;
  }
}

type Member = readonly [owner: string, member: string];

const TRAPPED: readonly Member[] = [
  ['Date', 'now'],
  ['Math', 'random'],
  ['performance', 'now'],
  ['crypto', 'randomUUID'],
  ['crypto', 'getRandomValues'],
  ['globalThis', 'setTimeout'],
  ['globalThis', 'setInterval'],
  ['globalThis', 'fetch'],
];

type Host = Record<string, Record<string, unknown> | undefined>;

function ownerOf(
  host: Host,
  name: string
): Record<string, unknown> | undefined {
  return name === 'globalThis'
    ? (host as unknown as Record<string, unknown>)
    : host[name];
}

export function trapAmbientAccess(
  options: { readonly mode?: 'throw' | 'record' } = {}
): AmbientTrap {
  const mode = options.mode ?? 'throw';
  const host = globalThis as unknown as Host;
  const seen: string[] = [];
  const restores: (() => void)[] = [];
  for (const [ownerName, member] of TRAPPED) {
    const owner = ownerOf(host, ownerName);
    const original = owner?.[member];
    if (owner === undefined || typeof original !== 'function') continue;
    const api = `${ownerName === 'globalThis' ? '' : `${ownerName}.`}${member}`;
    const trap = (...args: unknown[]): unknown => {
      seen.push(api);
      if (mode === 'throw') throw new AmbientAccessError(api);
      return (original as (...a: unknown[]) => unknown)(...args);
    };
    owner[member] = trap;
    restores.push(() => {
      owner[member] = original;
    });
  }
  let released = false;
  const release = (): void => {
    if (released) return;
    released = true;
    for (const restore of restores.reverse()) restore();
  };
  return {
    attempts: () => seen.slice(),
    release,
    [Symbol.dispose]: release,
  };
}

export async function withoutAmbientAccess<T>(
  body: () => Promise<T> | T
): Promise<T> {
  const trap = trapAmbientAccess();
  try {
    return await body();
  } finally {
    trap.release();
  }
}
