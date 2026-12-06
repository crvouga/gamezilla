import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';
import type { ReplayAuth } from './replay-mutation';

export type MutationTxWrapper = (args: {
  readonly tx: MutationDb;
  readonly auth: ReplayAuth;
  readonly mutationId: string;
}) => MutationDb;

export type CommittedMutations = {
  readonly db: SqlClient;
  readonly auth: ReplayAuth;
  readonly mutationIds: readonly string[];
  readonly captures?: readonly WriteCaptureSnapshot[];
};

export type CommittedMutationListener = (
  batch: CommittedMutations
) => Promise<void>;

export type MutationLifecycle = {
  readonly wrapMutationTx?: MutationTxWrapper;
  readonly onCommittedMutations?: CommittedMutationListener;
};
