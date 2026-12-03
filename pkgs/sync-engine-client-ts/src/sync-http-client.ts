import type { Timers } from '@pkgs/clock-shared-ts/types';
import { observeSync } from '@pkgs/observability-root-shared-ts/span';
import type {
  BlobChunkUpload,
  BlobTransport,
  BlobUploadStatus,
} from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import { BLOB_HEADERS } from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import {
  BlobRefusedError,
  isBlobRefusalCode,
} from '@pkgs/sync-engine-shared-ts/failures';
import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import type {
  MutationUploadResult,
  MutationUploadRow,
} from './mutation-upload-queue';
import { postQueryBatch } from './post-query-batch';
import { validateWireQueryBatch } from './query-wire-validation';
import type { QueryRequest } from './subscription-runtime';
import { SyncHttpPayloadTooLargeError } from './sync-http-payload-too-large-error';
import { SyncHttpRateLimitError } from './sync-http-rate-limit-error';
import { SyncHttpServerError } from './sync-http-server-error';
import { validMutationResponse } from './valid-mutation-response';

export type SyncHttpFetch = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

export type GetFreshAuthToken = (options?: {
  readonly skipCache?: boolean;
}) => Promise<string | null>;

export type SyncClientAuth = {
  readonly getAccountId: () => string | null;
  readonly getDeviceId: () => string | null;
  readonly getSessionToken: () => string | null;
};

export class SyncApiAuthError extends Error {
  readonly reason: 'expired' | 'revoked' | 'upgrade_required';
  constructor(
    reason: 'expired' | 'revoked' | 'upgrade_required',
    message?: string
  ) {
    super(message ?? `auth:${reason}`);
    this.reason = reason;
  }
}

export type SyncHttpClientPaths = {
  readonly query: string;
  readonly mutations: string;
  readonly blobs?: string;
};

export type CreateSyncHttpClientOptions = {
  readonly getBaseUrl: () => string;
  readonly fetchFn: SyncHttpFetch;
  readonly auth: SyncClientAuth;
  readonly getFreshAuthToken?: GetFreshAuthToken | undefined;
  readonly paths?: SyncHttpClientPaths | undefined;
  readonly anonIdHeader?: string | undefined;
  readonly timers: Timers;
  readonly now: () => number;
};

const FRESH_TOKEN_TIMEOUT_MS = 4_000;
const TOKEN_EXPIRY_SKEW_MS = 30_000;
const DEFAULT_PATHS = {
  query: '/api/query',
  mutations: '/api/mutations',
  blobs: '/api/blobs',
} as const;

type WireFields = {
  readonly error?: unknown;
  readonly code?: unknown;
  readonly reason?: unknown;
  readonly message?: unknown;
  readonly maxBytes?: unknown;
  readonly responses?: unknown;
  readonly state?: unknown;
  readonly received?: unknown;
  readonly exp?: unknown;
};

function isRecord(value: unknown): value is WireFields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readJsonRecord(response: Response): Promise<WireFields> {
  const body: unknown = await response.json().catch(() => null);
  return isRecord(body) ? body : {};
}

function sessionTokenLikelyValid(token: string, now: () => number): boolean {
  const [, segment] = token.split('.');
  if (segment === undefined) return true;
  try {
    const b64 = segment.replace(/-/g, '+').replace(/_/g, '/');
    const json = globalThis.atob(b64);
    const payload: unknown = JSON.parse(json);
    if (!isRecord(payload) || typeof payload.exp !== 'number') return true;
    return payload.exp * 1000 > now() + TOKEN_EXPIRY_SKEW_MS;
  } catch {
    return true;
  }
}
const DEFAULT_ANON_ID_HEADER = 'x-anon-id';

function raceFreshToken(
  getFresh: () => Promise<string | null>,
  timers: Timers
): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v: string | null): void => {
      if (settled) return;
      settled = true;
      resolve(v);
    };
    const timer = timers.setTimeout(() => done(null), FRESH_TOKEN_TIMEOUT_MS);
    void getFresh()
      .then((t) => {
        timers.clearTimeout(timer);
        done(t);
      })
      .catch(() => {
        timers.clearTimeout(timer);
        done(null);
      });
  });
}

async function resolveBearerToken(
  auth: SyncClientAuth,
  getFreshAuthToken: GetFreshAuthToken | undefined,
  deps: { readonly now: () => number; readonly timers: Timers },
  options?: { readonly skipCache?: boolean }
): Promise<string | null> {
  if (auth.getAccountId() === null) return null;
  const skipCache = options?.skipCache === true;
  if (!skipCache) {
    const cached = auth.getSessionToken();
    if (
      cached !== null &&
      cached.length > 0 &&
      sessionTokenLikelyValid(cached, deps.now)
    ) {
      return cached;
    }
  }
  if (getFreshAuthToken !== undefined) {
    const fresh = await raceFreshToken(
      () => getFreshAuthToken(options),
      deps.timers
    );
    if (fresh !== null && fresh.length > 0) return fresh;
  }
  return auth.getSessionToken();
}

function authHeadersFromBearer(
  token: string | null,
  deviceId: string | null,
  anonIdHeader: string
): Record<string, string> {
  if (token !== null && token.length > 0) {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    if (deviceId !== null && deviceId.length > 0) {
      headers[anonIdHeader] = deviceId;
    }
    return headers;
  }
  if (deviceId !== null && deviceId.length > 0) {
    return { [anonIdHeader]: deviceId };
  }
  return {};
}

export type SyncHttpClient = {
  readonly postQueries: (
    requests: readonly QueryRequest[]
  ) => Promise<readonly QueryResponse[]>;
  readonly postMutations: (
    mutations: readonly MutationUploadRow[]
  ) => Promise<MutationUploadResult>;
  readonly blobs: BlobTransport;
};

type SyncRequest = {
  readonly method: 'GET' | 'POST' | 'PUT';
  readonly path: string;
  readonly body?: string | Uint8Array;
  readonly headers?: Readonly<Record<string, string>>;
};

type PostJsonArgs = {
  readonly options: CreateSyncHttpClientOptions;
  readonly anonIdHeader: string;
  readonly request: SyncRequest;
  readonly bearer: string | null;
  readonly deviceId: string | null;
};

function requestBody(
  body: string | Uint8Array
): string | Uint8Array<ArrayBuffer> {
  return typeof body === 'string' ? body : body.slice();
}

function postJson(args: PostJsonArgs): Promise<Response> {
  const { request } = args;
  return args.options.fetchFn(`${args.options.getBaseUrl()}${request.path}`, {
    method: request.method,
    headers: {
      'Content-Type': 'application/json',
      [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
      ...request.headers,
      ...authHeadersFromBearer(args.bearer, args.deviceId, args.anonIdHeader),
    },
    ...(request.body === undefined ? {} : { body: requestBody(request.body) }),
  });
}

async function throwIfBlobRefused(response: Response): Promise<void> {
  if (response.status !== 422) return;
  const json = await readJsonRecord(response);
  if (json.error === 'blob' && isBlobRefusalCode(json.code))
    throw new BlobRefusedError(json.code);
}

async function throwForFailure(response: Response, path: string) {
  await throwIfBlobRefused(response);
  if (response.status === 401) {
    const json = await readJsonRecord(response);
    if (json.reason === 'upgrade_required') {
      throw new SyncApiAuthError('upgrade_required');
    }
    throw new SyncApiAuthError(
      json.reason === 'revoked' ? 'revoked' : 'expired',
      typeof json.message === 'string' ? json.message : undefined
    );
  }
  if (response.status === 429) {
    const retryHeader = response.headers.get('Retry-After');
    const retryAfterMs =
      retryHeader !== null && /^\d+$/.test(retryHeader)
        ? Number(retryHeader) * 1_000
        : 2_000;
    throw new SyncHttpRateLimitError(retryAfterMs);
  }
  if (response.status === 413) {
    const json = await readJsonRecord(response);
    throw new SyncHttpPayloadTooLargeError(
      typeof json.maxBytes === 'number' ? json.maxBytes : null
    );
  }
  if (response.status >= 500) {
    const text = await response.text().catch(() => '');
    throw new SyncHttpServerError(path, response.status, text);
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(
      `${path} failed (${response.status})${text.length > 0 ? `: ${text}` : ''}`
    );
  }
}

async function sendAuthed(
  options: CreateSyncHttpClientOptions,
  anonIdHeader: string,
  request: SyncRequest
): Promise<unknown> {
  const { path } = request;
  const deps = {
    now: options.now,
    timers: options.timers,
  };
  const deviceId = options.auth.getDeviceId();
  let bearer = await resolveBearerToken(
    options.auth,
    options.getFreshAuthToken,
    deps
  );
  let response = await postJson({
    options,
    anonIdHeader,
    request,
    bearer,
    deviceId,
  });
  if (response.status === 401 && options.getFreshAuthToken !== undefined) {
    const refusal: unknown = await response.json().catch(() => null);
    if (
      typeof refusal === 'object' &&
      refusal !== null &&
      'reason' in refusal &&
      refusal.reason === 'upgrade_required'
    )
      throw new SyncApiAuthError('upgrade_required');
    const previous = bearer;
    bearer = await resolveBearerToken(
      options.auth,
      options.getFreshAuthToken,
      deps,
      { skipCache: true }
    );
    if (
      previous !== null &&
      bearer !== null &&
      previous === bearer &&
      deviceId !== null &&
      deviceId.length > 0
    ) {
      bearer = null;
    }
    response = await postJson({
      options,
      anonIdHeader,
      request,
      bearer,
      deviceId,
    });
  }
  await throwForFailure(response, path);
  return response.json();
}

export function createSyncHttpClient(
  options: CreateSyncHttpClientOptions
): SyncHttpClient {
  const paths = options.paths ?? DEFAULT_PATHS;
  const anonIdHeader = options.anonIdHeader ?? DEFAULT_ANON_ID_HEADER;
  const authed = (path: string, body: string) =>
    sendAuthed(options, anonIdHeader, { method: 'POST', path, body });
  const blobBase = paths.blobs ?? DEFAULT_PATHS.blobs;
  const blobRequest = (request: SyncRequest) =>
    sendAuthed(options, anonIdHeader, request);

  return {
    postQueries: (requests) =>
      observeSync('read', () => postQueriesVia(authed, paths.query, requests)),
    postMutations: (mutations) =>
      observeSync(
        'write',
        async () =>
          (await authed(
            paths.mutations,
            JSON.stringify({ mutations })
          )) as MutationUploadResult,
        undefined,
        (result) => validMutationResponse(result, mutations)
      ),
    blobs: createBlobTransport(blobBase, blobRequest),
  };
}

async function postQueriesVia(
  postAuthedJson: (path: string, body: string) => Promise<unknown>,
  path: string,
  requests: readonly QueryRequest[]
): Promise<readonly QueryResponse[]> {
  return postQueryBatch(async (chunk) => {
    const body = await postAuthedJson(path, JSON.stringify({ queries: chunk }));
    return validateWireQueryBatch(
      isRecord(body) ? body.responses : undefined,
      chunk.length
    );
  }, requests);
}

function isBlobUploadStatus(value: unknown): value is BlobUploadStatus {
  return (
    isRecord(value) &&
    (value.state === 'unknown' ||
      value.state === 'uploading' ||
      value.state === 'ready') &&
    Array.isArray(value.received) &&
    value.received.every((index) => typeof index === 'number')
  );
}

function createBlobTransport(
  base: string,
  request: (request: SyncRequest) => Promise<unknown>
): BlobTransport {
  return {
    putChunk: async (chunk: BlobChunkUpload) => {
      await request({
        method: 'PUT',
        path: `${base}/${chunk.id}/chunks/${String(chunk.index)}`,
        body: chunk.bytes,
        headers: {
          'Content-Type': 'application/octet-stream',
          [BLOB_HEADERS.size]: String(chunk.declaration.size),
          [BLOB_HEADERS.contentType]: chunk.declaration.contentType,
          [BLOB_HEADERS.sha256]: chunk.declaration.sha256,
          [BLOB_HEADERS.chunkSha256]: chunk.sha256,
        },
      });
    },
    status: async (id) => {
      const status = await request({ method: 'GET', path: `${base}/${id}` });
      if (!isBlobUploadStatus(status))
        throw new Error(`${base}/${id} returned a malformed upload status`);
      return status;
    },
    complete: async (id) => {
      await request({ method: 'POST', path: `${base}/${id}/complete` });
    },
  };
}
