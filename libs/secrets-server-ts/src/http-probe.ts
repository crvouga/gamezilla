// @io-wall-ok network
import * as dns from 'node:dns/promises';
import * as http from 'node:http';
import * as https from 'node:https';
import { cliClock } from '@libs/secrets-shared-ts/cli-io';

export type HealthResult = {
  ok: boolean;
  status?: number;
  durationMs: number;
  resolvedIp?: string;
  error?: string;
  body?: string;
  location?: string;
};

type ProbeTarget = {
  readonly isHttps: boolean;
  readonly hostname: string;
  readonly port: string;
  readonly path: string;
  readonly resolvedIp: string;
};

type Resolution =
  | { readonly ok: true; readonly ip: string }
  | { readonly ok: false; readonly error: string };

const MAX_BODY_CHARS = 1024 * 1024;

export async function httpProbe(
  rawUrl: string,
  timeoutMs = 5000
): Promise<HealthResult> {
  const start = cliClock.now();
  const url = new URL(rawUrl);
  const isHttps = url.protocol === 'https:';
  const hostname = url.hostname;
  const port = url.port || (isHttps ? '443' : '80');

  const resolution = await resolveFirstIpv4(hostname);
  if (!resolution.ok) {
    return failedProbe(start, resolution.error);
  }
  const target: ProbeTarget = {
    isHttps,
    hostname,
    port,
    path: url.pathname + url.search,
    resolvedIp: resolution.ip,
  };
  return requestHealth(target, timeoutMs, start);
}

async function resolveFirstIpv4(hostname: string): Promise<Resolution> {
  try {
    const results = await dns.resolve4(hostname);
    const first = results[0];
    if (first === undefined) {
      return { ok: false, error: 'DNS returned no A records' };
    }
    return { ok: true, ip: first };
  } catch (err) {
    return {
      ok: false,
      error: `DNS failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

function failedProbe(
  start: number,
  error: string,
  resolvedIp?: string
): HealthResult {
  return {
    ok: false,
    durationMs: cliClock.now() - start,
    error,
    ...(resolvedIp !== undefined && { resolvedIp }),
  };
}

function requestHealth(
  target: ProbeTarget,
  timeoutMs: number,
  start: number
): Promise<HealthResult> {
  return new Promise((resolve) => {
    const lib = target.isHttps ? https : http;
    const req = lib.request(requestOptions(target, timeoutMs), (res) => {
      collectBody(res, (body) => {
        resolve(responseResult(res, body, start, target.resolvedIp));
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve(failedProbe(start, 'Timeout', target.resolvedIp));
    });

    req.on('error', (err) => {
      resolve(failedProbe(start, err.message, target.resolvedIp));
    });

    req.end();
  });
}

function requestOptions(target: ProbeTarget, timeoutMs: number) {
  return {
    hostname: target.resolvedIp,
    port: target.port,
    path: target.path,
    method: 'GET',
    timeout: timeoutMs,
    headers: {
      Host: target.hostname,
      'User-Agent': 'healthcheck/1.0',
    },
    ...(target.isHttps && { servername: target.hostname }),
  };
}

function collectBody(
  res: http.IncomingMessage,
  onBody: (body: string) => void
): void {
  let body = '';
  res.setEncoding('utf8');
  res.on('data', (chunk: string) => {
    if (body.length < MAX_BODY_CHARS) body += chunk;
  });
  res.on('end', () => onBody(body));
}

function responseResult(
  res: http.IncomingMessage,
  body: string,
  start: number,
  resolvedIp: string
): HealthResult {
  const statusCode = res.statusCode;
  const location = locationOf(res.headers['location']);
  return {
    ok: (statusCode ?? 0) < 500,
    durationMs: cliClock.now() - start,
    resolvedIp,
    ...(statusCode !== undefined && { status: statusCode }),
    ...(body.length > 0 && { body }),
    ...(location !== undefined && location.length > 0 && { location }),
  };
}

function locationOf(header: string | string[] | undefined): string | undefined {
  if (typeof header === 'string') return header;
  return Array.isArray(header) ? header[0] : undefined;
}
