import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { observeSync } from '@pkgs/observability-root-shared-ts/span';
import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import type { MutationUploadRow } from './mutation-upload-queue';
import { postQueryBatch } from './post-query-batch';
import { validateWireQueryBatch } from './query-wire-validation';
import type { QueryRequest } from './subscription-runtime-types';
import { SyncHttpPayloadTooLargeError } from './sync-http-payload-too-large-error';
import { SyncHttpRateLimitError } from './sync-http-rate-limit-error';
import { SyncHttpServerError } from './sync-http-server-error';
import { isRecord } from './unknown-record';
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
const DEFAULT_PATHS: SyncHttpClientPaths = {
  query: '/api/query',
  mutations: '/api/mutations',
};

function sessionTokenLikelyValid(token: string, now: () => number): boolean {
  const parts = token.split('.');
  if (parts.length < 2) return true;
  try {
    const b64 = present(parts[1], 'parts[1]')
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    const payload: unknown = JSON.parse(globalThis.atob(b64));
    const exp = isRecord(payload) ? payload['exp'] : undefined;
    if (typeof exp !== 'number') return true;
    return exp * 1000 > now() + TOKEN_EXPIRY_SKEW_MS;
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
  ) => Promise<unknown>;
};

type PostJsonArgs = {
  readonly options: CreateSyncHttpClientOptions;
  readonly anonIdHeader: string;
  readonly path: string;
  readonly body: string;
  readonly bearer: string | null;
  readonly deviceId: string | null;
};

function postJson(args: PostJsonArgs): Promise<Response> {
  return args.options.fetchFn(`${args.options.getBaseUrl()}${args.path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
      ...authHeadersFromBearer(args.bearer, args.deviceId, args.anonIdHeader),
    },
    body: args.body,
  });
}

async function readJsonRecord(
  response: Response
): Promise<Readonly<Record<string, unknown>>> {
  const json: unknown = await response.json().catch(() => ({}));
  return isRecord(json) ? json : {};
}

async function readText(response: Response): Promise<string> {
  return response.text().catch(() => '');
}

async function authFailure(response: Response): Promise<SyncApiAuthError> {
  const json = await readJsonRecord(response);
  if (json['reason'] === 'upgrade_required') {
    return new SyncApiAuthError('upgrade_required');
  }
  const message = json['message'];
  return new SyncApiAuthError(
    json['reason'] === 'revoked' ? 'revoked' : 'expired',
    typeof message === 'string' ? message : undefined
  );
}

function rateLimitFailure(response: Response): SyncHttpRateLimitError {
  const retryHeader = response.headers.get('Retry-After');
  const retryAfterMs =
    retryHeader !== null && /^\d+$/.test(retryHeader)
      ? Number(retryHeader) * 1_000
      : 2_000;
  return new SyncHttpRateLimitError(retryAfterMs);
}

async function payloadTooLargeFailure(
  response: Response
): Promise<SyncHttpPayloadTooLargeError> {
  const json = await readJsonRecord(response);
  const maxBytes = json['maxBytes'];
  return new SyncHttpPayloadTooLargeError(
    typeof maxBytes === 'number' ? maxBytes : null
  );
}

function otherFailureMessage(
  path: string,
  status: number,
  text: string
): string {
  const detail = text.length > 0 ? `: ${text}` : '';
  return `${path} failed (${status})${detail}`;
}

async function throwForFailure(
  response: Response,
  path: string
): Promise<void> {
  const status = response.status;
  if (status === 401) throw await authFailure(response);
  if (status === 429) throw rateLimitFailure(response);
  if (status === 413) throw await payloadTooLargeFailure(response);
  if (status >= 500) {
    throw new SyncHttpServerError(path, status, await readText(response));
  }
  if (!response.ok) {
    throw new Error(
      otherFailureMessage(path, status, await readText(response))
    );
  }
}

type AuthedPost = Omit<PostJsonArgs, 'bearer'>;

async function rejectUpgradeRequired(response: Response): Promise<void> {
  const refusal: unknown = await response.json().catch(() => null);
  if (isRecord(refusal) && refusal['reason'] === 'upgrade_required') {
    throw new SyncApiAuthError('upgrade_required');
  }
}

function bearerAfterRenewal(
  previous: string | null,
  renewed: string | null,
  deviceId: string | null
): string | null {
  const unchanged =
    previous !== null && renewed !== null && previous === renewed;
  return unchanged && deviceId !== null && deviceId.length > 0 ? null : renewed;
}

type Renewal = {
  readonly post: AuthedPost;
  readonly previous: string | null;
  readonly refresh: GetFreshAuthToken;
  readonly deps: { readonly now: () => number; readonly timers: Timers };
};

async function retryUnauthorized(
  renewal: Renewal,
  response: Response
): Promise<Response> {
  const { post, previous, refresh, deps } = renewal;
  await rejectUpgradeRequired(response);
  const renewed = await resolveBearerToken(post.options.auth, refresh, deps, {
    skipCache: true,
  });
  return postJson({
    ...post,
    bearer: bearerAfterRenewal(previous, renewed, post.deviceId),
  });
}

async function postAuthedJson(
  options: CreateSyncHttpClientOptions,
  anonIdHeader: string,
  path: string,
  body: string
): Promise<unknown> {
  const deps = {
    now: options.now,
    timers: options.timers,
  };
  const post: AuthedPost = {
    options,
    anonIdHeader,
    path,
    body,
    deviceId: options.auth.getDeviceId(),
  };
  const bearer = await resolveBearerToken(
    options.auth,
    options.getFreshAuthToken,
    deps
  );
  const response = await postJson({ ...post, bearer });
  const refresh = options.getFreshAuthToken;
  const final =
    response.status === 401 && refresh !== undefined
      ? await retryUnauthorized(
          { post, previous: bearer, refresh, deps },
          response
        )
      : response;
  await throwForFailure(final, path);
  return final.json();
}

export function createSyncHttpClient(
  options: CreateSyncHttpClientOptions
): SyncHttpClient {
  const paths = options.paths ?? DEFAULT_PATHS;
  const anonIdHeader = options.anonIdHeader ?? DEFAULT_ANON_ID_HEADER;
  const authed = (path: string, body: string) =>
    postAuthedJson(options, anonIdHeader, path, body);

  return {
    postQueries: (requests) =>
      observeSync('read', () => postQueriesVia(authed, paths.query, requests)),
    postMutations: (mutations) =>
      observeSync(
        'write',
        () => authed(paths.mutations, JSON.stringify({ mutations })),
        undefined,
        (result) => validMutationResponse(result, mutations)
      ),
  };
}

async function postQueriesVia(
  postAuthedJson: (path: string, body: string) => Promise<unknown>,
  path: string,
  requests: readonly QueryRequest[]
): Promise<readonly QueryResponse[]> {
  return postQueryBatch(async (chunk) => {
    const body: unknown = await postAuthedJson(
      path,
      JSON.stringify({ queries: chunk })
    );
    const responses = isRecord(body) ? body['responses'] : undefined;
    return validateWireQueryBatch(responses, chunk.length);
  }, requests);
}
