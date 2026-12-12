import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { assertModeratedText, textSlots } from './moderated-text';
import type {
  Mutation,
  ReplicatedMutationInput,
  ServerMutation,
  ServerMutationAction,
  ServerMutationInput,
} from './mutations-types';

const DEFAULT_OPERATION_EXPIRY_MS = 24 * 60 * 60 * 1000;
const MAX_OPERATION_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ACTION_LIFETIME_MS = 24 * 60 * 60 * 1000;

type AnyServerMutationInput = ServerMutationInput<string, unknown, unknown>;

function isWithin(value: number, max: number): boolean {
  return Number.isInteger(value) && value > 0 && value <= max;
}

function resolveExpiry(input: AnyServerMutationInput): number {
  const expiresAfterMs = input.expiresAfterMs ?? DEFAULT_OPERATION_EXPIRY_MS;
  assert.ok(
    isWithin(expiresAfterMs, MAX_OPERATION_EXPIRY_MS),
    `Mutation ${input.name}: expiresAfterMs must be within 1..${String(MAX_OPERATION_EXPIRY_MS)}`
  );
  return expiresAfterMs;
}

function resolveAction(
  input: AnyServerMutationInput
): { readonly action: ServerMutationAction } | Record<never, never> {
  const { action } = input;
  if (action === undefined) return {};
  assert.ok(
    isWithin(action.lifetimeMs, MAX_ACTION_LIFETIME_MS),
    `Mutation ${input.name}: action.lifetimeMs must be within 1..${String(MAX_ACTION_LIFETIME_MS)}`
  );
  return {
    action: {
      kind: action.kind,
      lifetimeMs: action.lifetimeMs,
      audience: action.audience ?? 'device',
    },
  };
}

function resolveSerializeBy(
  input: AnyServerMutationInput
): Pick<ServerMutation<string, unknown, unknown>, 'serializeBy'> {
  return input.serializeBy === undefined
    ? {}
    : { serializeBy: input.serializeBy };
}

function toServerMutation(
  input: AnyServerMutationInput
): ServerMutation<string, unknown, unknown> {
  const expiresAfterMs = resolveExpiry(input);
  const action = resolveAction(input);
  return {
    name: input.name,
    execution: 'server',
    args: input.args,
    result: input.result,
    expiresAfterMs,
    requiresOnline: input.requiresOnline ?? false,
    ...action,
    ...resolveSerializeBy(input),
    run: () => Promise.resolve(),
  };
}

function withModeratedText(m: Mutation<unknown>): Mutation<unknown> {
  const slots = textSlots(m.args);
  if (slots.every((slot) => slot.rule === undefined)) return m;
  return {
    ...m,
    async run(ctx, args) {
      assertModeratedText(slots, args, ctx.env.contentRules);
      await m.run(ctx, args);
    },
  };
}

export function defineMutation<const N extends string, A, R>(
  m: ServerMutationInput<N, A, R>
): ServerMutation<N, A, R>;
export function defineMutation<A>(m: ReplicatedMutationInput<A>): Mutation<A>;
export function defineMutation(
  m: AnyServerMutationInput | ReplicatedMutationInput<unknown>
): Mutation<unknown> {
  return m.execution === 'server' ? toServerMutation(m) : withModeratedText(m);
}
