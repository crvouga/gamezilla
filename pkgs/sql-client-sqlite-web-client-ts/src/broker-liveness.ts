// @io-wall-ok platform
import { liveSqlDbHostSuccessor } from '@pkgs/sql-client-sqlite-web-shared-ts/sql-db-host-protocol';

export type LivenessLocks = Pick<LockManager, 'request'> &
  Partial<Pick<LockManager, 'query'>>;

export type HeldLock = { readonly name: string; readonly release: () => void };

const MAX_LIVENESS_SLOTS = 1024;

function tryHoldLock(
  locks: LivenessLocks,
  name: string
): Promise<HeldLock | null> {
  return new Promise((resolve) => {
    void locks.request(name, { ifAvailable: true }, (lock) => {
      if (lock === null) {
        resolve(null);
        return;
      }
      return new Promise<void>((release) => resolve({ name, release }));
    });
  });
}

export async function holdLivenessLock(
  locks: LivenessLocks | undefined,
  prefix: string
): Promise<HeldLock | null> {
  if (locks === undefined) return null;
  for (let slot = 1; slot <= MAX_LIVENESS_SLOTS; slot++) {
    const held = await tryHoldLock(locks, `${prefix}:${slot}`);
    if (held !== null) return held;
  }
  throw new Error(
    `No free liveness slot for "${prefix}" among ${MAX_LIVENESS_SLOTS} slots`
  );
}

export async function liveBrokerSuccessor(
  locks: LivenessLocks | undefined,
  protocolVersion: number
): Promise<number> {
  const { held } = (await locks?.query?.()) ?? {};
  return liveSqlDbHostSuccessor(
    protocolVersion,
    (held ?? []).flatMap(({ name }) => name ?? [])
  );
}

export function defaultLocks(): LivenessLocks | undefined {
  return globalThis.navigator?.locks;
}
