import { PaddleApiError } from './paddle-api-error';
import type { Guard } from './paddle-guards';
import { acceptAnyValue, arrayOf, isRecord } from './paddle-guards';
import type { PaddleEnvelope } from './wire';
import {
  PADDLE_API_VERSION,
  PADDLE_LIVE_ORIGIN,
  PADDLE_SANDBOX_ORIGIN,
} from './wire';

export type PaddleFetch = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

export function paddleOriginForApiKey(apiKey: string): string {
  return apiKey.startsWith('pdl_sdbx_')
    ? PADDLE_SANDBOX_ORIGIN
    : PADDLE_LIVE_ORIGIN;
}

function errorField(payload: unknown, key: 'code' | 'detail'): string | null {
  if (!isRecord(payload) || !isRecord(payload['error'])) return null;
  const value = payload['error'][key];
  return typeof value === 'string' ? value : null;
}

function paginationOf(
  meta: unknown
): NonNullable<PaddleEnvelope<unknown>['meta']> {
  const pagination = isRecord(meta) ? meta['pagination'] : undefined;
  if (!isRecord(pagination)) return {};
  const next = pagination['next'];
  return {
    pagination: {
      has_more: pagination['has_more'] === true,
      next: typeof next === 'string' ? next : null,
    },
  };
}

export class PaddleApi {
  constructor(
    private readonly options: {
      readonly apiKey: string;
      readonly origin: string;
      readonly fetch: PaddleFetch;
    }
  ) {}

  async request<T>(
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    guard: Guard<T>,
    body?: unknown
  ): Promise<PaddleEnvelope<T>> {
    const response = await this.options.fetch(
      new URL(path, this.options.origin).toString(),
      {
        method,
        headers: {
          authorization: `Bearer ${this.options.apiKey}`,
          'paddle-version': PADDLE_API_VERSION,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }
    );
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new PaddleApiError(
        response.status,
        errorField(payload, 'code'),
        errorField(payload, 'detail')
      );
    }
    if (!isRecord(payload)) {
      throw new PaddleApiError(
        response.status,
        null,
        'unexpected response body'
      );
    }
    const data: unknown = payload['data'];
    if (!guard(data)) {
      throw new PaddleApiError(
        response.status,
        null,
        'unexpected response data'
      );
    }
    return { data, meta: paginationOf(payload['meta']) };
  }

  async data<T>(
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    guard: Guard<T>,
    body?: unknown
  ): Promise<T> {
    return (await this.request(method, path, guard, body)).data;
  }

  async send(
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    body?: unknown
  ): Promise<void> {
    await this.request(method, path, acceptAnyValue, body);
  }

  async list<T>(path: string, guard: Guard<T>): Promise<readonly T[]> {
    const isItems = arrayOf(guard);
    const out: T[] = [];
    let next: string | null = path;
    for (let page = 0; next !== null && page < 100; page += 1) {
      const envelope: PaddleEnvelope<readonly T[]> = await this.request(
        'GET',
        next,
        isItems
      );
      out.push(...envelope.data);
      const cursor = envelope.meta?.pagination;
      next =
        cursor?.has_more === true && typeof cursor.next === 'string'
          ? `${new URL(cursor.next).pathname}${new URL(cursor.next).search}`
          : null;
    }
    return out;
  }
}
