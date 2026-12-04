import { isStorageFullError } from '@pkgs/sync-engine-shared-ts/storage-full-error';
import { recordBestEffortFailure } from './best-effort-failure';
import type { SyncHarnessBase } from './harness-types';
import { peerClientIdsSharingRawDb } from './lifecycle';
import type { SyncHarness } from './scenario-system';

export function oweRestart(
  s: SyncHarness,
  clientId: string,
  opts: { readonly fresh?: boolean } = {}
): void {
  s.runtime.owed.restart.add(clientId);
  if (opts.fresh === true) s.runtime.owed.fresh.add(clientId);
}

export function forgetOwedRestart(s: SyncHarness, clientId: string): void {
  s.runtime.owed.restart.delete(clientId);
  s.runtime.owed.fresh.delete(clientId);
}

export function oweRevokedRestart(s: SyncHarness, clientId: string): void {
  oweRestart(s, clientId, { fresh: true });
  for (const peerId of peerClientIdsSharingRawDb(s.clients, clientId)) {
    oweRestart(s, peerId, { fresh: true });
  }
}

export function restoreNetworkForIdle(surface: SyncHarnessBase): void {
  const network = surface.kit.network;
  network.releaseAll();
  network.restoreAllNetwork();
  network.clearNodeFaults();
}

export async function ensureServerUp(surface: SyncHarnessBase): Promise<void> {
  try {
    await surface.node('server').restart({ preserveLocalDb: true });
  } catch (error: unknown) {
    recordBestEffortFailure('server restart', error);
  }
}

export function isExpectedRestartFault(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('crash during epoch migrate') ||
    msg === 'harness: fail next open'
  );
}

export async function restartClientWithRetry(
  surface: SyncHarnessBase,
  clientId: string,
  opts?: { readonly preserveLocalDb?: boolean }
): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await surface.node(clientId).restart({
        preserveLocalDb: opts?.preserveLocalDb !== false,
      });
      return;
    } catch (error) {
      if (isExpectedRestartFault(error)) continue;
      throw error;
    }
  }
}

export async function restartClientForConverge(
  surface: SyncHarnessBase,
  clientId: string,
  opts?: { readonly preserveLocalDb?: boolean }
): Promise<void> {
  surface.clearEdgeFaults();
  await ensureServerUp(surface);
  surface.node(clientId).auth('valid');
  await restartClientWithRetry(surface, clientId, opts);
}

export async function prepareRestart(surface: SyncHarnessBase): Promise<void> {
  surface.clearEdgeFaults();
  restoreNetworkForIdle(surface);
  await ensureServerUp(surface);
}

export async function restoreAllNetwork(s: SyncHarness): Promise<void> {
  for (const sub of s.runtime.poolSubscriptions) sub[Symbol.dispose]();
  s.runtime.poolSubscriptions.clear();
  s.clearStoragePressure();
  s.clearFailNextOpen();
  for (const id of s.clients.keys()) s.net(id, 'all').set('ok');
  await s.brokerRestart();
  await ensureServerUp(s);
}

export function resetClockSkews(surface: SyncHarnessBase): void {
  surface.node('server').skewClock(0);
  for (const id of surface.clients.keys()) {
    surface.node(id).skewClock(0);
  }
}

function isKnownClient(s: SyncHarness, id: string): boolean {
  return s.clients.has(id) || s.runtime.kernel.metas.has(id);
}

function restoreSettleAuth(s: SyncHarness, skip: ReadonlySet<string>): void {
  for (const id of s.clients.keys()) {
    if (skip.has(id)) continue;
    s.node(id).auth('valid');
  }
}

export async function prepareClientsForInSync(s: SyncHarness): Promise<void> {
  const owed = s.runtime.owed;
  const ids = [...owed.restart].filter((id) => isKnownClient(s, id));
  s.clearEdgeFaults();
  restoreSettleAuth(s, owed.fresh);
  if (ids.length === 0) {
    owed.restart.clear();
    owed.fresh.clear();
    return;
  }
  for (const id of ids) {
    await restartClientForConverge(s, id, {
      preserveLocalDb: !owed.fresh.has(id),
    });
  }
  owed.restart.clear();
  owed.fresh.clear();
  if (s.clients.size > 0) await s.advance(50);
  await restoreAllNetwork(s);
  restoreNetworkForIdle(s);
  resetClockSkews(s);
}

export function isToleratedPoolError(error: unknown): boolean {
  if (isStorageFullError(error)) return true;
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('UNIQUE constraint') ||
    msg.includes('unique constraint') ||
    msg.includes('SQLITE_CONSTRAINT') ||
    msg.includes('harness: crash') ||
    msg.includes('harness: fail next open')
  );
}
