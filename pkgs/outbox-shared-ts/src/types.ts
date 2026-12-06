import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { Message, MessageTag } from '@pkgs/message-shared-ts/message';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

export type OutboxSendCtx = {
  readonly tx: SqlTx;
  readonly env: {
    readonly now: () => Date;
    readonly createId: () => string;
    readonly serverNow?: () => Date;
  };
};

export type OutboxPrepareCtx = {
  readonly db: SqlClient;
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly objectStore?: ObjectStore;
};

export type OutboxConsumerCtx = {
  readonly tx: SqlTx;
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly objectStore?: ObjectStore;
};

export type OutboxRetryPolicy = {
  readonly maxAttempts: number;
  readonly backoffMs: readonly number[];
};

export const DEFAULT_OUTBOX_RETRY_POLICY: OutboxRetryPolicy = {
  maxAttempts: 8,
  backoffMs: [1_000, 5_000, 15_000, 60_000, 300_000],
};

export type OutboxAfterCommit = (db: Pick<SqlTx, 'query'>) => Promise<void>;

export type OutboxConsumerResult = {
  readonly notifyUserIds?: readonly string[];
  readonly afterCommit?: OutboxAfterCommit;
};

export type OutboxHandlerResult = void | OutboxConsumerResult;

export type OutboxPreparedHandler = (
  ctx: OutboxConsumerCtx
) => Promise<OutboxHandlerResult>;

export type OutboxConsumerDef<P = unknown> = {
  readonly id: string;
  readonly delivery?: 'background';
  readonly on: MessageTag<P>;
  readonly retryPolicy?: OutboxRetryPolicy;
  readonly recurEveryMs?: number;
  readonly erases?: readonly string[];
  readonly prepareAndBind?: (
    ctx: OutboxPrepareCtx,
    payload: unknown
  ) => Promise<OutboxPreparedHandler>;
  readonly handler: (
    ctx: OutboxConsumerCtx,
    payload: P
  ) => Promise<OutboxHandlerResult>;
};

export type OutboxSendInput = {
  readonly id: string;
  readonly message: Message;
  readonly availableAt?: Date;
};
