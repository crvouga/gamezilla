// @io-wall-ok network
import { classifyHttpFetchError } from './errors';
import type { HttpClient } from './types';

async function wallFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  try {
    return await globalThis.fetch(input, init);
  } catch (err) {
    throw classifyHttpFetchError(err);
  }
}

export function createGlobalHttpClient(): HttpClient {
  return {
    fetch: wallFetch,
  };
}

export function globalHttpFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  return wallFetch(input, init);
}
