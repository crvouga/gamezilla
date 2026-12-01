import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type {
  AnyServerMutation,
  MutationRegistry,
  ServerMutation,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { isServerMutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { BlobReader } from './blob-ref';

export type ExecuteEnv = {
  readonly actorId: string;
  readonly deviceId: string;
  readonly accountId: string | null;
  readonly isAnon: boolean;
  readonly now: () => Date;
};

export type ReadOnlyDb = {
  readonly query: <T extends Record<string, unknown>>(
    query: Sql<T>
  ) => Promise<T[]>;
};

export type StepReconciliation<T> =
  | { readonly found: true; readonly value: T }
  | { readonly found: false };

export type StepEffect<T> = {
  readonly run: (idempotencyKey: string) => Promise<T>;
  readonly result: StandardSchemaV1<unknown, T>;
  readonly idempotencyWindowMs?: number;
  readonly reconcile?: (
    idempotencyKey: string
  ) => Promise<StepReconciliation<T>>;
};

export type OperationHandle = {
  readonly id: string;
  readonly attempt: number;
  readonly idempotencyKey: string;
  readonly step: <T>(key: string, effect: StepEffect<T>) => Promise<T>;
};

export type AuthorizeCtx = {
  readonly db: ReadOnlyDb;
  readonly env: ExecuteEnv;
};

export type ExecuteCtx = AuthorizeCtx & {
  readonly operation: OperationHandle;
  readonly sql: SqlClient;
  readonly blobs: BlobReader;
};

export type ActionRequired<R> = {
  readonly requiresAction: true;
  readonly result: R;
  readonly url: string;
};

export function requireAction<R>(
  result: R,
  action: { readonly url: string }
): ActionRequired<R> {
  return { requiresAction: true, result, url: action.url };
}

export function isActionRequired<R>(
  output: R | ActionRequired<R>
): output is ActionRequired<R> {
  return (
    typeof output === 'object' &&
    output !== null &&
    (output as { requiresAction?: unknown }).requiresAction === true &&
    'url' in output
  );
}

export type Authorize<A> = {
  bivarianceHack(ctx: AuthorizeCtx, args: A): Promise<void>;
}['bivarianceHack'];

export type Execute<A, R> = {
  bivarianceHack(ctx: ExecuteCtx, args: A): Promise<R | ActionRequired<R>>;
}['bivarianceHack'];

export type MutationExecutor<A = unknown, R = unknown> = {
  readonly contract: ServerMutation<string, A, R>;
  readonly authorize?: Authorize<A>;
  readonly execute: Execute<A, R>;
};

export type MutationExecutorRegistry = Readonly<
  Record<string, MutationExecutor<unknown, unknown>>
>;

export function mutationExecutorRegistry(
  executors: readonly MutationExecutor<unknown, unknown>[]
): MutationExecutorRegistry {
  const out: Record<string, MutationExecutor<unknown, unknown>> = {};
  for (const executor of executors) {
    const name = executor.contract.name;
    assert.ok(out[name] === undefined, `Duplicate mutation executor: ${name}`);
    out[name] = executor;
  }
  return out;
}

function serverContracts(
  mutations: MutationRegistry
): readonly AnyServerMutation[] {
  return Object.values(mutations).filter(isServerMutation);
}

export function assertExecutorsMatchContracts(
  mutations: MutationRegistry,
  executors: MutationExecutorRegistry
): void {
  for (const contract of serverContracts(mutations)) {
    const executor = executors[contract.name];
    assert.ok(
      executor !== undefined,
      `Server mutation ${contract.name} has no server implementation`
    );
    assert.ok(
      executor.contract === contract,
      `Server mutation ${contract.name}: implementation targets a different contract`
    );
  }
  for (const name of Object.keys(executors)) {
    const contract = mutations[name];
    assert.ok(
      contract !== undefined && isServerMutation(contract),
      `Mutation implementation ${name} has no registered server mutation`
    );
  }
}
