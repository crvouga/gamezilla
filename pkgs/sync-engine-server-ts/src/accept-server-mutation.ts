import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { collectBlobRefs } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import type {
  ExecuteEnv,
  MutationExecutorRegistry,
} from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { MAX_OPERATION_ARGS_BYTES } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import {
  canonicalJson,
  sha256Hex,
} from '@pkgs/sync-engine-shared-ts/canonical';
import type { AnyServerMutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { claimBlobRefs } from './blob-claims';
import { insertOperation, readOperation } from './operation-store';

export type AcceptanceAuth = {
  readonly actorId: string;
  readonly deviceId: string;
  readonly accountId: string | null;
  readonly isAnon: boolean;
};

export type AcceptanceDeps = {
  readonly auth: AcceptanceAuth;
  readonly now: () => number;
  readonly createId: CreateId;
  readonly executors?: MutationExecutorRegistry;
};

export type AcceptedMutation = {
  readonly id: string;
  readonly name: string;
  readonly clientId: string;
  readonly createdAt: string;
};

const NO_LOCAL_WRITES: WriteCaptureSnapshot = {
  tables: [],
  ids: {},
  images: {},
};

function operationArgsHash(rawArgs: unknown): string {
  return sha256Hex(canonicalJson(rawArgs));
}

function executeEnv(deps: AcceptanceDeps): ExecuteEnv {
  return {
    actorId: deps.auth.actorId,
    deviceId: deps.auth.deviceId,
    accountId: deps.auth.accountId,
    isAnon: deps.auth.isAnon,
    now: () => new Date(deps.now()),
  };
}

export async function acceptServerMutation(args: {
  readonly txc: Pick<SqlClient, 'query' | 'run'>;
  readonly deps: AcceptanceDeps;
  readonly mutation: AcceptedMutation;
  readonly contract: AnyServerMutation;
  readonly rawArgs: unknown;
  readonly parsedArgs: unknown;
}): Promise<WriteCaptureSnapshot> {
  const { txc, deps, mutation, contract, parsedArgs } = args;
  const encoded = canonicalJson(parsedArgs);
  if (new TextEncoder().encode(encoded).byteLength > MAX_OPERATION_ARGS_BYTES)
    throw new MutationError('ARGS_TOO_LARGE', 'The request is too large.');
  await deps.executors?.[mutation.name]?.authorize?.(
    { db: txc, env: executeEnv(deps) },
    parsedArgs
  );
  const nowMs = deps.now();
  await claimBlobRefs(txc, {
    actorId: deps.auth.actorId,
    mutationId: mutation.id,
    refs: collectBlobRefs(parsedArgs),
    nowMs,
  });
  const createdAtMs = Math.min(Date.parse(mutation.createdAt), nowMs);
  const scope = deps.auth.accountId ?? deps.auth.actorId;
  const key = contract.serializeBy?.(parsedArgs);
  await insertOperation(txc, deps.createId, {
    mutationId: mutation.id,
    name: mutation.name,
    identity: { ...deps.auth, clientId: mutation.clientId },
    args: encoded,
    argsHash: operationArgsHash(args.rawArgs),
    serialKey: key === undefined ? null : `${scope}:${key}`,
    acceptedAtMs: nowMs,
    expiresAtMs: createdAtMs + contract.expiresAfterMs,
  });
  return NO_LOCAL_WRITES;
}

export async function conflictsWithAcceptedOperation(
  txc: Pick<SqlClient, 'query'>,
  mutation: AcceptedMutation,
  rawArgs: unknown
): Promise<boolean> {
  const stored = await readOperation(txc, mutation.id);
  if (stored === undefined) return false;
  return (
    stored.name !== mutation.name ||
    stored.args_hash !== operationArgsHash(rawArgs)
  );
}
