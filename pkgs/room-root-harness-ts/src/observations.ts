import { defineProperty } from '@pkgs/harness-root-shared-ts/define-property';
import type { JsonValue } from '@pkgs/harness-root-shared-ts/json';
import { assertJsonValue } from '@pkgs/harness-root-shared-ts/json';
import { canonicalRoomJson } from '@pkgs/room-root-shared-ts/hash-room-state';
import type { RoomHarness } from './harness';

export function asJson(value: unknown): JsonValue {
  const parsed: unknown = JSON.parse(canonicalRoomJson(value));
  return assertJsonValue(parsed);
}

export function clientIds(s: RoomHarness): string[] {
  return [...s.kit.clients.keys()];
}

export function seed(s: RoomHarness): string {
  return s.kit.seed.toString();
}

export async function serverHash(s: RoomHarness): Promise<string> {
  return s.kit.serverHash();
}

export async function serverState(s: RoomHarness): Promise<JsonValue> {
  return asJson(await s.kit.serverSnapshot());
}

export function clientState(s: RoomHarness): Record<string, JsonValue> {
  const out: Record<string, JsonValue> = {};
  for (const [id, c] of s.kit.clients) {
    out[id] = asJson(c.snapshot());
  }
  return out;
}

export function clientHash(s: RoomHarness): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, c] of s.kit.clients) {
    if (!c.isConnected() || c.isCrashed()) continue;
    out[id] = c.hash();
  }
  return out;
}

export function connected(s: RoomHarness): string[] {
  return [...s.kit.clients.entries()]
    .filter(([, c]) => c.isConnected() && !c.isCrashed())
    .map(([id]) => id);
}

export function crashedIds(s: RoomHarness): string[] {
  return [...s.kit.clients.entries()]
    .filter(([, c]) => c.isCrashed())
    .map(([id]) => id);
}

export function heldClients(s: RoomHarness): string[] {
  return clientIds(s).filter((id) => s.kit.net(id).state() === 'hold');
}

export function downClients(s: RoomHarness): string[] {
  return clientIds(s).filter((id) => s.kit.net(id).down());
}

export function releasableClients(s: RoomHarness): string[] {
  return clientIds(s).filter(
    (id) => s.kit.net(id).impaired() && !s.kit.net(id).down()
  );
}

export function linkUpClients(s: RoomHarness): string[] {
  return clientIds(s).filter((id) => !s.kit.net(id).down());
}

export function impairedClients(s: RoomHarness): string[] {
  return clientIds(s).filter((id) => s.kit.net(id).impaired());
}

export function allLiveConnected(s: RoomHarness): boolean {
  return [...s.kit.clients.values()].every(
    (c) => c.isCrashed() || c.isConnected()
  );
}

export function caps(s: RoomHarness): string[] {
  return [...s.session.caps];
}

export function partitioned(s: RoomHarness): string[] {
  return s.session.network.partitions().map(([a, b]) => `${a}|${b}`);
}

export function quiet(s: RoomHarness): boolean {
  return s.session.network.inFlight() === 0;
}

export function lossyNetwork(s: RoomHarness): boolean {
  const f = s.session.network.faults();
  return (
    f.dropProbability > 0 ||
    f.duplicateProbability > 0 ||
    f.partitionProbability > 0
  );
}

export function serverCrashed(s: RoomHarness): boolean {
  return s.kit.isServerCrashed();
}

export function clock(s: RoomHarness): number {
  return s.session.ports.clock.now();
}

export async function logSeq(s: RoomHarness): Promise<number> {
  return s.kit.storage.getLastSeq(s.kit.topic);
}

export function lastRejection(s: RoomHarness): Record<string, JsonValue> {
  const out: Record<string, JsonValue> = {};
  for (const [id, c] of s.kit.clients) {
    const err = c.lastRejection();
    out[id] = err === null ? null : asJson(err);
  }
  return out;
}

export function rosterSize(s: RoomHarness): number {
  return s.kit.server.getRoster().length;
}

export async function invariantViolations(s: RoomHarness): Promise<string[]> {
  const v = await s.kit.checkInvariants();
  return v === null ? [] : [`${v.invariant}: ${v.detail}`];
}

export async function inSync(s: RoomHarness): Promise<boolean> {
  const h = await serverHash(s);
  const hashes = clientHash(s);
  return connected(s).every((id) => hashes[id] === h);
}

export const invariants = defineProperty({
  name: 'invariants',
  check: async (s: RoomHarness) => {
    if (serverCrashed(s)) return;
    const msgs = await invariantViolations(s);
    if (msgs.length > 0) throw new Error(msgs.join('; '));
  },
});

const CONVERGE_GRACE_CHECKPOINTS = 2;

async function healthyButDiverged(s: RoomHarness): Promise<boolean> {
  if (!quiet(s)) return false;
  if (lossyNetwork(s)) return false;
  if (serverCrashed(s)) return false;
  if (partitioned(s).length > 0) return false;
  if (impairedClients(s).length > 0) return false;
  if (!allLiveConnected(s)) return false;
  return !(await inSync(s));
}

export const staysInSync = defineProperty({
  name: 'staysInSync',
  setup: () => ({ strikes: 0 }),
  check: async (s: RoomHarness, model: { strikes: number }) => {
    if (!(await healthyButDiverged(s))) return { strikes: 0 };
    const strikes = model.strikes + 1;
    if (strikes > CONVERGE_GRACE_CHECKPOINTS) {
      throw new Error('quiet but diverged');
    }
    return { strikes };
  },
});
