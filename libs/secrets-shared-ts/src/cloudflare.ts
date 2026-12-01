// @io-wall-ok clock timers random network environment
import { cliHttp } from './cli-io';
export const HEX32_RE = /^[0-9a-f]{32}$/;

export function cfHeaders(token?: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token ?? process.env['CLOUDFLARE_API_TOKEN'] ?? ''}`,
    'Content-Type': 'application/json',
  };
}

export function cfAccountId(): string {
  return (process.env['CLOUDFLARE_ACCOUNT_ID'] ?? '').trim();
}

export async function probeCfPermission(
  headers: Record<string, string>,
  method: string,
  url: string,
  jsonBody?: unknown
): Promise<boolean> {
  try {
    const opts: RequestInit = { method, headers };
    if (jsonBody !== undefined) opts.body = JSON.stringify(jsonBody);
    const res = await cliHttp.fetch(url, opts);
    await res.arrayBuffer();
    return res.status !== 403;
  } catch {
    return true;
  }
}
