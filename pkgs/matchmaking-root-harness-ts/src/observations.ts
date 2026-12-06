import { present } from '@pkgs/assert-root-shared-ts/present';
import { defineProperty } from '@pkgs/harness-root-shared-ts/define-property';
import {
  assertJsonValue,
  type JsonValue,
} from '@pkgs/harness-root-shared-ts/json';
import type { MatchmakingHarness } from './facade';
import { assertReplicaAgreement } from './facade';
import { mmOf, ownerOf } from './refs';

function normalizeJsonItem(value: unknown): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Date) return value.toISOString();
  return value;
}

function normalizeForJson(root: unknown): unknown {
  const box: { out: unknown } = { out: null };
  const pending: {
    readonly src: unknown;
    readonly set: (v: unknown) => void;
  }[] = [
    {
      src: root,
      set: (v) => {
        box.out = v;
      },
    },
  ];
  for (let i = 0; i < 1_000_000; i++) {
    const task = pending.pop();
    if (task === undefined) return box.out;
    const raw = normalizeJsonItem(task.src);
    if (raw === null || typeof raw !== 'object') {
      task.set(raw === undefined ? null : raw);
      continue;
    }
    if (Array.isArray(raw)) {
      const arr: unknown[] = new Array(raw.length);
      task.set(arr);
      for (const [idx, item] of raw.entries()) {
        pending.push({
          src: item,
          set: (v) => {
            arr[idx] = v;
          },
        });
      }
      continue;
    }
    const rec: Record<string, unknown> = {};
    task.set(rec);
    for (const [key, val] of Object.entries(raw)) {
      if (val === undefined) continue;
      pending.push({
        src: val,
        set: (v) => {
          rec[key] = v;
        },
      });
    }
  }
  throw new Error('asJson: value exceeds traversal limit');
}

export function asJson(value: unknown): JsonValue {
  if (value === undefined) return null;
  return assertJsonValue(normalizeForJson(value));
}

export function caps(s: MatchmakingHarness): string[] {
  return [...s.session.caps];
}

export function pairAllowed(
  s: MatchmakingHarness,
  ownerA: string,
  ownerB: string
): Promise<boolean> {
  return s.mm.canPair(ownerA, ownerB);
}

export function privateStatus(
  s: MatchmakingHarness,
  ownerId: string,
  participantId: string
) {
  return s.mm.status(ownerId, participantId);
}

export function currentOf(
  s: MatchmakingHarness,
  ownerId: string,
  replicaId?: string
) {
  return mmOf(s, replicaId).current(ownerId);
}

export function replicaIds(s: MatchmakingHarness): string[] {
  return [...s.replicas.keys()];
}

export function participantIds(s: MatchmakingHarness): Record<string, string> {
  return Object.fromEntries(s.refs);
}

export async function agreementViolations(
  s: MatchmakingHarness
): Promise<string[]> {
  try {
    await assertReplicaAgreement(s);
    return [];
  } catch (e) {
    return [e instanceof Error ? e.message : String(e)];
  }
}

export async function statusById(
  s: MatchmakingHarness,
  participantId: string,
  replicaId?: string
): Promise<JsonValue> {
  return asJson(
    await mmOf(s, replicaId).status(ownerOf(s, participantId), participantId)
  );
}

export async function statusOf(
  s: MatchmakingHarness,
  ref: string,
  replicaId?: string
): Promise<JsonValue> {
  const id = s.refs.get(ref);
  if (id === undefined) return null;
  return asJson(await mmOf(s, replicaId).status(ownerOf(s, id), id));
}

export async function statuses(
  s: MatchmakingHarness,
  replicaId?: string
): Promise<Record<string, JsonValue>> {
  const out: Record<string, JsonValue> = {};
  for (const [ref, id] of s.refs) {
    out[ref] = asJson(await mmOf(s, replicaId).status(ownerOf(s, id), id));
  }
  return out;
}

export async function statusAcrossReplicas(
  s: MatchmakingHarness,
  participantId: string
): Promise<Record<string, JsonValue>> {
  const out: Record<string, JsonValue> = {};
  for (const id of s.replicas.keys()) {
    out[id] = asJson(
      await s.replica(id).mm.status(ownerOf(s, participantId), participantId)
    );
  }
  return out;
}

export function lastTick(s: MatchmakingHarness): JsonValue {
  return asJson(s.last.tick);
}

export function lastTickAll(s: MatchmakingHarness): JsonValue {
  return asJson(s.last.tickAll);
}

export function lastLeave(s: MatchmakingHarness): JsonValue {
  return asJson(s.last.leave);
}

export function lastUpdate(s: MatchmakingHarness): JsonValue {
  return asJson(s.last.update);
}

export function lastHttp(s: MatchmakingHarness): JsonValue {
  return asJson(s.last.http);
}

export async function matched(
  s: MatchmakingHarness,
  refs: readonly string[],
  replicaId?: string
): Promise<boolean> {
  for (const ref of refs) {
    const id = s.refs.get(ref);
    if (id === undefined) continue;
    const st = await mmOf(s, replicaId).status(ownerOf(s, id), id);
    if (st?.status === 'matched') return true;
  }
  return false;
}

export async function matchFingerprint(s: MatchmakingHarness): Promise<string> {
  const parts: string[] = [];
  for (const id of s.refs.values()) {
    const st = await s.mm.status(ownerOf(s, id), id);
    if (st?.status !== 'matched') {
      parts.push(`${id}:waiting`);
      continue;
    }
    const peers = st.peers
      .map((x) => x.participantId)
      .sort()
      .join(',');
    parts.push(`${id}:${st.matchId}:${peers}`);
  }
  return parts.sort().join('|');
}

export const replicasAgree = defineProperty({
  name: 'replicasAgree',
  check: async (s: MatchmakingHarness) => {
    const v = await agreementViolations(s);
    if (v.length > 0) throw new Error(present(v[0], 'v[0]'));
  },
});
