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
      `${api} was called while ambient access is trapped: take the instant, seed or id as an explicit input (libs/tools-harness-ts/scripts/determinism-policy.ts)`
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

function ownerNamed(name: string): object | undefined {
  const owner: unknown = Reflect.get(globalThis, name);
  if (typeof owner === 'function') return owner;
  return typeof owner === 'object' && owner !== null ? owner : undefined;
}

function apiName(ownerName: string, member: string): string {
  return `${ownerName === 'globalThis' ? '' : `${ownerName}.`}${member}`;
}

export function trapAmbientAccess(
  options: { readonly mode?: 'throw' | 'record' } = {}
): AmbientTrap {
  const mode = options.mode ?? 'throw';
  const seen: string[] = [];
  const restores: (() => void)[] = [];
  for (const [ownerName, member] of TRAPPED) {
    const owner = ownerNamed(ownerName);
    if (owner === undefined) continue;
    const original: unknown = Reflect.get(owner, member);
    if (typeof original !== 'function') continue;
    const api = apiName(ownerName, member);
    const trap = (...args: unknown[]): unknown => {
      seen.push(api);
      if (mode === 'throw') throw new AmbientAccessError(api);
      return original(...args);
    };
    Reflect.set(owner, member, trap);
    restores.push(() => {
      Reflect.set(owner, member, original);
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
