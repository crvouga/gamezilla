export const SYNC_PROTOCOL_VERSION = 3 as const;

export const MAX_MUTATIONS_BATCH = 64;

export const MAX_MUTATIONS_BODY_BYTES = MAX_MUTATIONS_BATCH * 16 * 1024;

export const MAX_FANOUT_ROWS = 64;

export const MAX_FANOUT_BYTES = 32 * 1024;

export const MAX_QUERY_BATCH = 64;

export const MAX_QUERY_BODY_BYTES = MAX_QUERY_BATCH * 4 * 1024;

export const PAYLOAD_TOO_LARGE = 'payload_too_large';

export type QueryRow = Record<string, unknown>;

export type QueryRequestItem = {
  readonly name: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly supportsRetryableErrors?: boolean;
  readonly lastHash?: string | undefined;
  readonly checkpoint?: string | undefined;
};

export type QueryBatchRequest = {
  readonly queries: readonly QueryRequestItem[];
};

export type QueryResponse =
  | {
      readonly status: 'ok';
      readonly checkpoint: string;
      readonly hash: string;
      readonly tables: Readonly<Record<string, readonly QueryRow[]>>;
    }
  | {
      readonly status: 'retry_later';
      readonly code: string;
      readonly retryAfterMs: number;
    }
  | { readonly status: 'not_modified' }
  | { readonly status: 'denied' };

export type QueryBatchResponse = {
  readonly responses: readonly QueryResponse[];
};

export type MutationRequestItem = {
  readonly id: string;
  readonly name: string;
  readonly args: string;
  readonly clientId: string;
  readonly seq: number;
  readonly createdAt: string;
  readonly originTraceparent: string | null;
  readonly correlation?: {
    readonly sessionId: string;
    readonly buildSha: string;
  };
};

export type MutationBatchRequest = {
  readonly mutations: readonly MutationRequestItem[];
};

export type MutationVerdict =
  | { readonly mutationId: string; readonly status: 'applied' }
  | {
      readonly mutationId: string;
      readonly status: 'rejected';
      readonly code: string;
      readonly message: string;
      readonly meta?: Readonly<Record<string, unknown>>;
    };

export type MutationBatchResponse = {
  readonly ok: true;
  readonly serverTimeMs: number;
  readonly verdicts: MutationVerdict[];
  readonly ackSeq: number;
  readonly topicPushSeqs?: Readonly<Record<string, string>>;
};

export type AuthErrorBody = {
  readonly error: 'auth';
  readonly reason: 'expired' | 'revoked' | 'upgrade_required';
  readonly message?: string;
};

export type PushMessage = {
  readonly pushSeq: string;
  readonly optimistic?: true;
  readonly tables?: readonly string[];
  readonly rows?: Readonly<Record<string, readonly QueryRow[]>>;
  readonly checkpoint?: string;
};

export const SYNC_PROTOCOL_HEADER = 'x-sync-protocol';
