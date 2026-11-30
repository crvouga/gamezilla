import type { HttpClient } from '@pkgs/http-client-shared-ts/types';

function basicAuth(user: string, token: string): string {
  return `Basic ${btoa(`${user}:${token}`)}`;
}

async function probe(
  http: HttpClient,
  url: string,
  init: RequestInit
): Promise<boolean> {
  try {
    const res = await http.fetch(url, init);
    return res.ok;
  } catch {
    return false;
  }
}

export function probeIngest(
  http: HttpClient,
  url: string,
  user: string,
  token: string
): Promise<boolean> {
  return probe(http, url, {
    method: 'POST',
    headers: {
      Authorization: basicAuth(user, token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ resourceSpans: [] }),
  });
}

export function probeQuery(
  http: HttpClient,
  url: string,
  user: string,
  token: string
): Promise<boolean> {
  return probe(http, `${url}/api/v2/search/tags?scope=span`, {
    headers: { Authorization: basicAuth(user, token) },
  });
}
