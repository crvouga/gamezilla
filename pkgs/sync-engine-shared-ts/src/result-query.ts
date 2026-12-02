import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { QueryChannelsCtx } from './queries-types';
import { MAX_RESULT_BYTES } from './v2';

export const DEFAULT_RESULT_BYTES = 64 * 1024;
export const DEFAULT_RESULT_STALE_AFTER_MS = 5 * 60 * 1000;

export type ResultRetention = 'essential' | 'opportunistic';

export type ResultPeriod = {
  readonly key: string;
  readonly endsAtMs: number;
};

export type PrewarmIdentity = { readonly actorId: string };

type ResultEntryChannel<P> = {
  bivarianceHack(params: P, ctx: QueryChannelsCtx): Topic[];
}['bivarianceHack'];

type ResultPrewarm<P> = {
  bivarianceHack(identity: PrewarmIdentity): P | null;
}['bivarianceHack'];

export type ResultQueryInput<N extends string, P, R> = {
  readonly name: N;
  readonly version?: number;
  readonly params?: StandardSchemaV1<unknown, P>;
  readonly result: StandardSchemaV1<unknown, R>;
  readonly sampleParams?: P;
  readonly retention?: ResultRetention;
  readonly staleAfterMs?: number;
  readonly maxBytes?: number;
  readonly sources?: readonly string[];
  readonly period?: (nowMs: number) => ResultPeriod;
  readonly prewarm?: ResultPrewarm<P>;
  readonly entryChannel?: ResultEntryChannel<P> | false;
};

export type ResultQueryDef<
  N extends string = string,
  P = unknown,
  R = unknown,
> = {
  readonly storage: 'result';
  readonly authority: 'server';
  readonly name: N;
  readonly version: number;
  readonly params: StandardSchemaV1<unknown, P>;
  readonly result: StandardSchemaV1<unknown, R>;
  readonly sampleParams?: P;
  readonly retention: ResultRetention;
  readonly staleAfterMs: number;
  readonly maxBytes: number;
  readonly sources: readonly string[];
  readonly period?: (nowMs: number) => ResultPeriod;
  readonly prewarm?: ResultPrewarm<P>;
  readonly entryChannel?: ResultEntryChannel<P> | false;
};

export function resultLimitsAreValid(def: {
  readonly name: string;
  readonly version: number;
  readonly staleAfterMs: number;
  readonly maxBytes: number;
}): string | null {
  if (!Number.isInteger(def.version) || def.version < 1)
    return `Query ${def.name}: version must be a positive integer`;
  if (!Number.isFinite(def.staleAfterMs) || def.staleAfterMs <= 0)
    return `Query ${def.name}: staleAfterMs must be positive`;
  if (
    !Number.isInteger(def.maxBytes) ||
    def.maxBytes <= 0 ||
    def.maxBytes > MAX_RESULT_BYTES
  )
    return `Query ${def.name}: maxBytes must be within 1..${String(MAX_RESULT_BYTES)}`;
  return null;
}

export type ComputedResult<R> = {
  readonly computed: true;
  readonly value: R;
  readonly sourceAsOfMs: number;
};

export function computedAsOf<R>(
  value: R,
  sourceAsOfMs: number
): ComputedResult<R> {
  return { computed: true, value, sourceAsOfMs };
}

export function isComputedResult<R>(
  output: R | ComputedResult<R>
): output is ComputedResult<R> {
  return (
    typeof output === 'object' &&
    output !== null &&
    'computed' in output &&
    output.computed === true &&
    'sourceAsOfMs' in output
  );
}

export type ResultParams<D> =
  D extends ResultQueryDef<string, infer P, unknown> ? P : never;

export type ResultValue<D> =
  D extends ResultQueryDef<string, unknown, infer R> ? R : never;
