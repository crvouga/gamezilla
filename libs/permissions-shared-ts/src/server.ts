import { UnauthorizedError } from '@libs/auth-shared-ts/unauthorized-error';
import type { TableDef } from '@pkgs/db-schema-root-shared-ts/define-table';
import type { DecisionOutput } from '@pkgs/dmn-shared-ts/evaluate';
import type { DecisionLayer } from '@pkgs/dmn-shared-ts/registry';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type {
  Mutation,
  MutationAuthorize,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';
import { authorizeAppMutation } from './authorize-app-mutation';
import { MUTATION_ACTIONS } from './mutation-actions';
import type { CaseInput } from './people';
import { CASE_NOW_MS, personOf } from './people';
import type { AppGrantKey, AppPermission } from './permission-catalog';
import { queryRequires } from './query-permission';
import type { ReasonWords } from './reasons';
import { requirePermission } from './require-permission';
import { storedRows } from './stored-rows';
import type { AppPolicy } from './world';
import { mutationEnvFor, openConformanceDb, seedAccess } from './world';

export class OperationRefused extends Error {
  constructor(detail: string) {
    super(`the server refused: ${detail}`);
    this.name = 'OperationRefused';
  }
}

export type ServerCase = {
  readonly db: SqlClient;
  readonly env: MutationEnv;
  readonly input: CaseInput;
  readonly nowMs: number;
  readonly guard: MutationAuthorize;
};

export type ServerOperation = (c: ServerCase) => Promise<void>;

export type ServerLayerOptions = {
  readonly tables: readonly TableDef[];
  readonly operationFor: (input: CaseInput) => ServerOperation | null;
  readonly seed?: (c: ServerCase) => Promise<void>;
  readonly policy?: AppPolicy;
  readonly guard?: MutationAuthorize;
  readonly reasons?: ReasonWords;
};

function isRefusal(
  error: unknown
): error is MutationError | UnauthorizedError | OperationRefused {
  return (
    error instanceof MutationError ||
    error instanceof UnauthorizedError ||
    error instanceof OperationRefused
  );
}

async function refusalOf(
  operation: ServerOperation,
  c: ServerCase
): Promise<Error | null> {
  try {
    await operation(c);
    return null;
  } catch (error) {
    if (isRefusal(error)) return error;
    throw error;
  }
}

function refusedAnswer(
  refusal: Error,
  reasons: ReasonWords | undefined
): DecisionOutput {
  if (reasons === undefined) return { answer: 'no' };
  const code = refusal instanceof MutationError ? refusal.code : refusal.name;
  const words = Object.entries(reasons).find(([key]) => key === code)?.[1];
  return { answer: 'no', reason: words ?? `unmapped: ${code}` };
}

async function answerCase(
  options: ServerLayerOptions,
  run: { readonly input: CaseInput; readonly operation: ServerOperation }
): Promise<DecisionOutput> {
  const db = await openConformanceDb(options.tables);
  try {
    const c: ServerCase = {
      db,
      env: mutationEnvFor(personOf(run.input), CASE_NOW_MS),
      input: run.input,
      nowMs: CASE_NOW_MS,
      guard: options.guard ?? authorizeAppMutation,
    };
    await seedAccess(db, {
      input: run.input,
      nowMs: CASE_NOW_MS,
      policy: options.policy,
    });
    await options.seed?.(c);
    const before = await storedRows(db, options.tables);
    const refusal = await refusalOf(run.operation, c);
    if (refusal === null) {
      return options.reasons === undefined
        ? { answer: 'yes' }
        : { answer: 'yes', reason: 'none' };
    }
    if ((await storedRows(db, options.tables)) !== before) {
      throw new Error('the refused operation changed stored rows');
    }
    return refusedAnswer(refusal, options.reasons);
  } finally {
    await db.disconnect();
  }
}

export function serverEnforcementLayer(
  options: ServerLayerOptions
): DecisionLayer {
  return {
    observes: options.reasons === undefined ? ['answer'] : ['answer', 'reason'],
    applies: (input) => options.operationFor(input) !== null,
    decide: (input) => {
      const operation = options.operationFor(input);
      if (operation === null) {
        throw new Error('conformance: the case has no server operation');
      }
      return answerCase(options, { input, operation });
    },
  };
}

async function parsedArgs<A>(mutation: Mutation<A>, raw: unknown): Promise<A> {
  const result = await mutation.args['~standard'].validate(raw);
  if (result.issues !== undefined) {
    throw new Error(`conformance: bad args for ${mutation.name}`);
  }
  return result.value;
}

async function replay(
  c: ServerCase,
  step: {
    readonly name: string;
    readonly args: unknown;
    readonly body?: (ctx: {
      readonly tx: ReturnType<typeof wrapMutationDb>['tx'];
      readonly env: MutationEnv;
    }) => Promise<void>;
  }
): Promise<void> {
  let refusal: MutationError | null = null;
  await c.db.transaction(async (txc) => {
    const { tx } = wrapMutationDb(txc, c.env);
    try {
      await c.guard({
        name: step.name,
        args: step.args,
        tx,
        env: c.env,
        serverNow: () => new Date(c.nowMs),
      });
      await step.body?.({ tx, env: c.env });
    } catch (error) {
      if (!(error instanceof MutationError)) throw error;
      refusal = error;
    }
  });
  if (refusal !== null) throw refusal;
}

export function replayOperation<A>(
  mutation: Mutation<A>,
  rawArgs: (c: ServerCase) => unknown
): ServerOperation {
  return async (c) => {
    const args = await parsedArgs(mutation, rawArgs(c));
    await replay(c, {
      name: mutation.name,
      args,
      body: (ctx) => mutation.run(ctx, args),
    });
  };
}

export function authorizeOperation(name: string): ServerOperation {
  return (c) => replay(c, { name, args: {} });
}

export function routeGuardOperation(
  permission: AppPermission
): ServerOperation {
  return async (c) => {
    await requirePermission({
      db: c.db,
      auth: {
        authenticatedAtMs: null,
        deviceId: c.env.deviceId,
        accountId: c.env.accountId,
        myId: c.env.actorId,
        isAnon: c.env.isAnon,
      },
      permission,
      nowMs: c.nowMs,
    });
  };
}

export function queryGuardOperation(key: AppGrantKey): ServerOperation {
  const authorize = queryRequires(key);
  return async (c) => {
    const allowed = await authorize({
      db: {
        query: (query) => c.db.query(sql<Record<string, unknown>>`${query}`),
      },
      env: c.env,
    });
    if (!allowed) throw new OperationRefused('the query denied the caller');
  };
}

export function allOperations(
  operations: readonly ServerOperation[]
): ServerOperation {
  return async (c) => {
    const refused = [];
    for (const operation of operations) {
      try {
        await operation(c);
      } catch (error) {
        if (!isRefusal(error)) throw error;
        refused.push(error);
      }
    }
    const [first] = refused;
    if (first === undefined) return;
    if (refused.length !== operations.length) {
      throw new Error(
        `conformance: ${String(refused.length)} of ${String(operations.length)} operations refused`
      );
    }
    throw first;
  };
}

export function mutationsDeclaring(key: AppGrantKey): readonly string[] {
  return Object.entries(MUTATION_ACTIONS)
    .filter(([, declared]) => declared === key)
    .map(([name]) => name);
}
