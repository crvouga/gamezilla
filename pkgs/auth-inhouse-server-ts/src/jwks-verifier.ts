import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import {
  createLocalJWKSet,
  errors,
  type JSONWebKeySet,
  type JWTPayload,
  jwtVerify,
} from 'jose';
import { isRecordLike } from './json-record';

export const JWT_CLOCK_TOLERANCE_S = 60;

export type JwtExpectations = {
  readonly issuer: string;
  readonly audience: string;
};

export type JwksVerifier = (
  token: string,
  expect: JwtExpectations
) => Promise<JWTPayload>;

function isJsonWebKeySet(value: unknown): value is JSONWebKeySet {
  if (!isRecordLike(value)) return false;
  const keys: unknown = value['keys'];
  return Array.isArray(keys) && keys.every((key) => isRecordLike(key));
}

async function fetchJwks(
  http: HttpClient,
  url: string
): Promise<JSONWebKeySet> {
  const res = await http.fetch(url, { method: 'GET' });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`jwks fetch failed: ${String(res.status)}`);
  }
  const body: unknown = await res.json();
  if (!isJsonWebKeySet(body)) {
    throw new Error('jwks response invalid');
  }
  return body;
}

export function createJwksVerifier(args: {
  readonly http: HttpClient;
  readonly jwksUrl: string;
  readonly clock: Clock;
}): JwksVerifier {
  let cached: JSONWebKeySet | null = null;
  const keys = async (refresh: boolean): Promise<JSONWebKeySet> => {
    if (cached === null || refresh) {
      cached = await fetchJwks(args.http, args.jwksUrl);
    }
    return cached;
  };
  const verifyWith = async (
    set: JSONWebKeySet,
    token: string,
    expect: JwtExpectations
  ): Promise<JWTPayload> => {
    const { payload } = await jwtVerify(token, createLocalJWKSet(set), {
      issuer: expect.issuer,
      audience: expect.audience,
      currentDate: new Date(args.clock.now()),
      clockTolerance: JWT_CLOCK_TOLERANCE_S,
    });
    return payload;
  };
  return async (token, expect) => {
    try {
      return await verifyWith(await keys(false), token, expect);
    } catch (error) {
      if (!(error instanceof errors.JWKSNoMatchingKey)) throw error;
      return await verifyWith(await keys(true), token, expect);
    }
  };
}
