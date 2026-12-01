import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type {
  Mutation,
  ReplicatedMutationInput,
  ServerMutation,
  ServerMutationInput,
} from './mutations-types';

const DEFAULT_OPERATION_EXPIRY_MS = 24 * 60 * 60 * 1000;
const MAX_OPERATION_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ACTION_LIFETIME_MS = 24 * 60 * 60 * 1000;

export function defineMutation<const N extends string, A, R>(
  m: ServerMutationInput<N, A, R>
): ServerMutation<N, A, R>;
export function defineMutation<A>(m: ReplicatedMutationInput<A>): Mutation<A>;
export function defineMutation(
  m: ServerMutationInput<string, unknown, unknown> | Mutation<unknown>
): Mutation<unknown> {
  if (m.execution !== 'server') return m as Mutation<unknown>;
  const input = m as ServerMutationInput<string, unknown, unknown>;
  const expiresAfterMs = input.expiresAfterMs ?? DEFAULT_OPERATION_EXPIRY_MS;
  assert.ok(
    Number.isInteger(expiresAfterMs) &&
      expiresAfterMs > 0 &&
      expiresAfterMs <= MAX_OPERATION_EXPIRY_MS,
    `Mutation ${input.name}: expiresAfterMs must be within 1..${String(MAX_OPERATION_EXPIRY_MS)}`
  );
  if (input.action !== undefined)
    assert.ok(
      Number.isInteger(input.action.lifetimeMs) &&
        input.action.lifetimeMs > 0 &&
        input.action.lifetimeMs <= MAX_ACTION_LIFETIME_MS,
      `Mutation ${input.name}: action.lifetimeMs must be within 1..${String(MAX_ACTION_LIFETIME_MS)}`
    );
  return {
    name: input.name,
    execution: 'server',
    args: input.args,
    result: input.result,
    expiresAfterMs,
    requiresOnline: input.requiresOnline ?? false,
    ...(input.action === undefined
      ? {}
      : {
          action: {
            kind: input.action.kind,
            lifetimeMs: input.action.lifetimeMs,
            audience: input.action.audience ?? 'device',
          },
        }),
    ...(input.serializeBy === undefined
      ? {}
      : { serializeBy: input.serializeBy }),
    run: () => Promise.resolve(),
  } as ServerMutation<string, unknown, unknown>;
}
