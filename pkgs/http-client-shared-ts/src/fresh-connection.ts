import type { HttpClient } from './types';

export function withFreshConnections(http: HttpClient): HttpClient {
  return {
    fetch: (input, init) => http.fetch(input, { ...init, keepalive: false }),
  };
}
