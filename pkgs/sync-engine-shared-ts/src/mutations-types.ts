import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { StandardSchemaV1 } from '@standard-schema/spec';

export type MutationDb = Pick<SqlClient, 'query' | 'run'>;

export type MutationEnv = {
  readonly turnGames?: TurnGames;
  readonly rooms?: RoomServicePort;
  readonly synthetic?: boolean;
  readonly actorId: string;
  readonly deviceId: string;
  readonly accountId: string | null;
  readonly isAnon: boolean;
  readonly now: () => Date;
  readonly createId: () => string;
  readonly serverNow?: () => Date;
  readonly authenticatedAtMs?: number;
  readonly contentRules?: ContentRules;
};

export type ContentRules = {
  checkWrite(kind: string, text: string): { readonly allowed: boolean };
};

export type MutationCtx = {
  readonly tx: MutationDb;
  readonly env: MutationEnv;
};

export class MutationError extends Error {
  readonly code: string;
  readonly meta: Record<string, unknown> | undefined;

  constructor(code: string, message: string, meta?: Record<string, unknown>) {
    super(message);
    this.name = 'MutationError';
    this.code = code;
    this.meta = meta;
  }
}

export type MutationFailure = {
  readonly rule: string;
  readonly code: string;
  readonly message: string;
  readonly meta?: Record<string, unknown>;
};

export type MutateResult =
  | { readonly ok: true; readonly mutationId: string }
  | { readonly ok: false; readonly failures: readonly MutationFailure[] };

type MutationRun<A> = {
  bivarianceHack(ctx: MutationCtx, args: A): Promise<void>;
}['bivarianceHack'];

export type ServerMutationAction = {
  readonly kind: 'open_url';
  readonly lifetimeMs: number;
  readonly audience: 'device' | 'account';
};

export type Mutation<A> = {
  readonly name: string;
  readonly execution?: 'replicated' | 'server';
  readonly args: StandardSchemaV1<unknown, A>;
  readonly constraintErrors?: Readonly<
    Record<string, { readonly code: string; readonly message: string }>
  >;
  readonly pendingUx?: 'instant' | 'local' | 'pending';
  /**
   * A server refusal keeps the rows this device already applied. The next
   * snapshot must not treat them as orphans.
   */
  readonly retainRowsOnRejection?: boolean;
  readonly contentRulesTime?: 'created' | 'replayed';
  readonly requiresOnline?: boolean;
  readonly run: MutationRun<A>;
};

export type MutationRegistry = Readonly<Record<string, Mutation<unknown>>>;

export type MutationAuthorizeCtx = {
  readonly name: string;
  readonly args: unknown;
  readonly tx: MutationDb;
  readonly env: MutationEnv;
  readonly serverNow: () => Date;
};

export type MutationAuthorize = (ctx: MutationAuthorizeCtx) => Promise<void>;

type ServerMutationSerializeBy<A> = {
  bivarianceHack(args: A): string;
}['bivarianceHack'];

export type ServerMutationInput<N extends string, A, R> = {
  readonly name: N;
  readonly execution: 'server';
  readonly args: StandardSchemaV1<unknown, A>;
  readonly result: StandardSchemaV1<unknown, R>;
  readonly action?: {
    readonly kind: 'open_url';
    readonly lifetimeMs: number;
    readonly audience?: 'device' | 'account';
  };
  readonly requiresOnline?: boolean;
  readonly serializeBy?: ServerMutationSerializeBy<A>;
  readonly expiresAfterMs?: number;
  readonly run?: never;
  readonly pendingUx?: never;
  readonly constraintErrors?: never;
  readonly contentRulesTime?: never;
};

export type ServerMutation<N extends string, A, R> = Mutation<A> & {
  readonly name: N;
  readonly execution: 'server';
  readonly result: StandardSchemaV1<unknown, R>;
  readonly action?: ServerMutationAction;
  readonly serializeBy?: ServerMutationSerializeBy<A>;
  readonly expiresAfterMs: number;
};

export type ReplicatedMutationInput<A> = Mutation<A> & {
  readonly execution?: 'replicated';
};

export type AnyServerMutation = ServerMutation<string, unknown, unknown>;

export function isServerMutation(
  mutation: Mutation<unknown>
): mutation is AnyServerMutation {
  return mutation.execution === 'server';
}

export type MutationArgs<D> = D extends Mutation<infer A> ? A : never;

export type MutationResult<D> =
  D extends ServerMutation<string, unknown, infer R> ? R : never;
