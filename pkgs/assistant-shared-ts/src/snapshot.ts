import type { PlayerModelState } from './player-model';
import type { SplitMix32State } from './rng';
import type { SessionState } from './session-model';

export type AssistantSnapshot = {
  readonly __brand: 'AssistantSnapshot';
  readonly data: string;
};

export type SnapshotV1 = {
  readonly v: 1;
  readonly signalSeq: number;
  readonly rng: SplitMix32State;
  readonly player: PlayerModelState;
  readonly session: {
    readonly lastUpdateAt: number;
    readonly budget: number;
    readonly lastPayloadAt: readonly (readonly [string, number])[];
    readonly lastIntentAt: readonly (readonly [string, number])[];
    readonly recentRefs: readonly string[];
  };
};

export function makeSnapshot(data: string): AssistantSnapshot {
  return { __brand: 'AssistantSnapshot', data };
}

export function snapshotData(snapshot: AssistantSnapshot): string {
  return snapshot.data;
}

export function serializeSnapshotV1(args: {
  signalSeq: number;
  rng: SplitMix32State;
  player: PlayerModelState;
  session: SessionState;
}): string {
  const body: SnapshotV1 = {
    v: 1,
    signalSeq: args.signalSeq,
    rng: args.rng,
    player: { ...args.player },
    session: {
      lastUpdateAt: args.session.lastUpdateAt,
      budget: args.session.budget,
      lastPayloadAt: [...args.session.lastPayloadAt.entries()],
      lastIntentAt: [...args.session.lastIntentAt.entries()],
      recentRefs: [...args.session.recentRefs],
    },
  };
  return JSON.stringify(body);
}

const PLAYER_NUMBER_KEYS = [
  'skill',
  'frustration',
  'hintsUsedThisAttempt',
  'repeatedMistakeCount',
  'lastActionAt',
] as const;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

function isStringArray(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isNumberPairArray(
  value: unknown
): value is readonly (readonly [string, number])[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        Array.isArray(entry) &&
        typeof entry[0] === 'string' &&
        typeof entry[1] === 'number'
    )
  );
}

function isSessionBody(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const { lastUpdateAt, budget, lastPayloadAt, lastIntentAt, recentRefs } =
    value;
  return (
    isNumber(lastUpdateAt) &&
    isNumber(budget) &&
    isNumberPairArray(lastPayloadAt) &&
    isNumberPairArray(lastIntentAt) &&
    isStringArray(recentRefs)
  );
}

function isPlayerBody(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return PLAYER_NUMBER_KEYS.every((key) => isNumber(value[key]));
}

function isRngBody(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const { x } = value;
  return isNumber(x);
}

function isSnapshotV1(value: unknown): value is SnapshotV1 {
  if (!isRecord(value)) return false;
  const { v, signalSeq, rng, player, session } = value;
  return (
    v === 1 &&
    isNumber(signalSeq) &&
    isRngBody(rng) &&
    isPlayerBody(player) &&
    isSessionBody(session)
  );
}

export function deserializeSnapshotV1(data: string): {
  signalSeq: number;
  rng: SplitMix32State;
  player: PlayerModelState;
  session: SessionState;
} {
  const parsed: unknown = JSON.parse(data);
  if (!isSnapshotV1(parsed)) {
    throw new Error('AssistantSnapshot: unsupported or corrupt snapshot');
  }
  const o = parsed;
  const session: SessionState = {
    lastUpdateAt: o.session.lastUpdateAt,
    budget: o.session.budget,
    lastPayloadAt: new Map(o.session.lastPayloadAt),
    lastIntentAt: new Map(o.session.lastIntentAt),
    recentRefs: [...o.session.recentRefs],
  };
  return {
    signalSeq: o.signalSeq,
    rng: { ...o.rng },
    player: { ...o.player },
    session,
  };
}
