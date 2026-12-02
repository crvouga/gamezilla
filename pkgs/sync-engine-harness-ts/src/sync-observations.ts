import {
  assertJsonValue,
  type JsonValue,
} from '@pkgs/harness-root-shared-ts/json';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

import { mutationStatus } from '@pkgs/sync-engine-client-ts/mutation-status';
import type { HarnessClient } from './client';
import { isClosedDatabaseError } from './invariants';
import type { SyncHarness } from './scenario-system';
import { SERVER_HTTP, syncEndpoint } from './traffic';
import { checkDomainInSync } from './wait-for-in-sync';

export function clientIds(s: SyncHarness): string[] {
  return [...s.clients.keys()].sort();
}

export function pending(s: SyncHarness): number {
  return s.pendingEventCount();
}

export const pendingEventCount = pending;

export function schedulerQuiescent(s: SyncHarness): boolean {
  return s.isSchedulerQuiescent();
}

export function quiet(s: SyncHarness): boolean {
  return s.isSchedulerQuiescent() && s.pendingEventCount() === 0;
}

export function caps(s: SyncHarness): string[] {
  return [...s.session.caps];
}

export function partitioned(s: SyncHarness): string[] {
  return s.session.network.partitions().map(([a, b]) => `${a}|${b}`);
}

export function clock(s: SyncHarness): number {
  return s.session.ports.clock.now();
}

export async function invariantViolations(s: SyncHarness): Promise<string[]> {
  try {
    const inv = await s.runtime.kit.checkInvariants();
    if (inv === null) return [];
    return [`${inv.invariant}: ${inv.detail}`];
  } catch (e) {
    return [e instanceof Error ? e.message : String(e)];
  }
}

export async function inSync(s: SyncHarness): Promise<boolean> {
  try {
    const v = await checkDomainInSync({
      clients: s.clients,
      server: s.server,
      domain: s.runtime.app.pack,
    });
    return v === null;
  } catch (e) {
    if (isClosedDatabaseError(e)) return false;
    throw e;
  }
}

export function restoreNetworkWeight(s: SyncHarness): number {
  return partitioned(s).length > 0 ? 1 : 0;
}

function dbFor(s: SyncHarness, nodeId: string): SqlClient | null {
  if (nodeId === 'server') return s.server.db;
  return s.clients.get(nodeId)?.db ?? null;
}

function clientFor(s: SyncHarness, clientId: string): HarnessClient | null {
  return s.clients.get(clientId) ?? null;
}

export async function outcome(
  s: SyncHarness,
  clientId: string,
  mutationId: string
): Promise<'confirmed' | 'rejected' | null> {
  const client = clientFor(s, clientId);
  if (client === null) return null;
  const status = await mutationStatus(client.db, mutationId);
  return status === 'pending' ? null : status;
}

export type RejectionRow = {
  readonly id: string;
  readonly mutationId: string;
  readonly code: string;
  readonly message: string;
};

export async function rejections(
  s: SyncHarness,
  clientId: string
): Promise<RejectionRow[]> {
  const client = clientFor(s, clientId);
  if (client === null) return [];
  const found = await client.rejections();
  return found.map((r) => ({
    id: r.id,
    mutationId: r.mutationId,
    code: r.code,
    message: r.message,
  }));
}

export function subscribedTopics(s: SyncHarness, clientId: string): string[] {
  return [...(clientFor(s, clientId)?.subscribedTopics() ?? [])].sort();
}

export function pubsubRemakeCount(s: SyncHarness, clientId: string): number {
  return clientFor(s, clientId)?.pubsubRemakeCount() ?? 0;
}

const OPENING_LIVE_CONNECTIONS = 2;

export function liveReconnects(s: SyncHarness, clientId: string): number {
  return Math.max(0, pubsubRemakeCount(s, clientId) - OPENING_LIVE_CONNECTIONS);
}

export function connection(s: SyncHarness, clientId: string): string | null {
  return clientFor(s, clientId)?.connection() ?? null;
}

export function deviceCanSynchronize(
  s: SyncHarness,
  clientId: string
): boolean {
  return (
    (clientFor(s, clientId)?.lifecycle.lifecycle.isOnline() ?? false) &&
    !s.kit.network.isHeld(clientId, 'sync') &&
    !s.kit.network.isEdgePartitioned(syncEndpoint(clientId), SERVER_HTTP)
  );
}

export function deviceOnlineSignal(s: SyncHarness, clientId: string): boolean {
  return clientFor(s, clientId)?.lifecycle.lifecycle.isOnline() ?? false;
}

export function lastError(s: SyncHarness, clientId: string): string | null {
  return clientFor(s, clientId)?.lastError() ?? null;
}

export function hasSynced(s: SyncHarness, clientId: string): boolean {
  return clientFor(s, clientId)?.hasSynced() ?? false;
}

export function netHeld(
  s: SyncHarness,
  nodeId: string,
  traffic: 'sync' | 'live' | 'all'
): boolean {
  return s.kit.network.isHeld(nodeId, traffic);
}

export function nodeNow(s: SyncHarness, nodeId: string): number {
  return s.node(nodeId).now();
}

export async function rows(
  s: SyncHarness,
  _label: string,
  nodeId: string,
  statement: Parameters<SqlClient['query']>[0]
): Promise<JsonValue[]> {
  const db = dbFor(s, nodeId);
  if (db === null) return [];
  const found = assertJsonValue(await db.query(statement), `rows(${nodeId})`);
  if (!Array.isArray(found)) {
    throw new Error(`rows: query on ${nodeId} did not return a list`);
  }
  return found;
}

export async function queuedEdits(
  s: SyncHarness,
  clientId: string
): Promise<string[] | null> {
  const client = clientFor(s, clientId);
  if (client === null) return null;
  const found = await client.db.query(sql<{ id: string }>`
    SELECT id FROM sync_engine_mutations
    WHERE deleted_at IS NULL
    ORDER BY seq ASC
  `);
  return found.map((row) => row.id);
}

export function deviceId(s: SyncHarness, clientId: string): string | null {
  return clientFor(s, clientId)?.deviceId ?? null;
}

export function actorId(s: SyncHarness, clientId: string): string | null {
  return clientFor(s, clientId)?.actorId ?? null;
}

export function postOutcome(s: SyncHarness, clientId: string): JsonValue {
  const post = s.runtime.lastPost.get(clientId);
  if (post === undefined) return null;
  return {
    ok: post.ok,
    verdicts: post.verdicts.map((v) => ({
      mutationId: v.mutationId,
      status: v.status,
    })),
    ...(post.error !== undefined ? { error: post.error } : {}),
  };
}

export function lastMutationId(
  s: SyncHarness,
  clientId: string
): string | null {
  return s.runtime.lastMutation.get(clientId)?.mutationId ?? null;
}

export function lastMutationFailures(
  s: SyncHarness,
  clientId: string
): string[] {
  return (s.runtime.lastMutation.get(clientId)?.failures ?? []).map(
    (f) => f.code
  );
}

export function lastMutationSettled(s: SyncHarness, clientId: string): boolean {
  return s.runtime.lastMutation.has(clientId);
}

export function lastMutationOk(s: SyncHarness, clientId: string): boolean {
  return s.runtime.lastMutation.get(clientId)?.ok ?? false;
}
