// @io-wall-ok clock timers random network environment
import { fetchWithRetry } from '@pkgs/async-root-shared-ts/fetch-with-retry';
import { cliHttp, cliTimers } from './cli-io';
import { cfHeaders, probeCfPermission } from './cloudflare';
import type { SecretInput } from './secret';
import { Secret } from './secret';

interface PermissionCheck {
  readonly label: string;
  readonly probe: Promise<boolean>;
}

interface ZoneChecks {
  readonly leading: readonly PermissionCheck[];
  readonly trailing: readonly PermissionCheck[];
}

const NO_ACCOUNTS_ERROR =
  'Token has no accessible accounts — check account scope';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function resultItems(body: unknown): readonly unknown[] {
  const result = isRecord(body) ? body['result'] : undefined;
  return Array.isArray(result) ? result : [];
}

function idOf(item: unknown): string | undefined {
  if (!isRecord(item)) return undefined;
  const id = item['id'];
  return typeof id === 'string' ? id : undefined;
}

function tokenStatus(body: unknown): string | undefined {
  const result = isRecord(body) ? body['result'] : undefined;
  const status = isRecord(result) ? result['status'] : undefined;
  return typeof status === 'string' ? status : undefined;
}

function permissionCheck(
  headers: Record<string, string>,
  label: string,
  url: string
): PermissionCheck {
  return { label, probe: probeCfPermission(headers, 'GET', url) };
}

function accountChecks(
  headers: Record<string, string>,
  accountId: string
): PermissionCheck[] {
  const base = `https://api.cloudflare.com/client/v4/accounts/${accountId}`;
  return [
    permissionCheck(
      headers,
      'Account Settings Read  (Account permission — wrangler account discovery)',
      base
    ),
    permissionCheck(
      headers,
      'Cloudflare Pages Edit  (Account permission)',
      `${base}/pages/projects`
    ),
    permissionCheck(
      headers,
      'Workers Scripts Edit   (Account permission)',
      `${base}/workers/scripts`
    ),
    permissionCheck(
      headers,
      'Workers KV Storage Edit (Account permission — wrangler deploy/delete)',
      `${base}/storage/kv/namespaces`
    ),
  ];
}

function zoneChecks(
  headers: Record<string, string>,
  zoneId: string
): PermissionCheck[] {
  const base = `https://api.cloudflare.com/client/v4/zones/${zoneId}`;
  return [
    permissionCheck(
      headers,
      'Zone Settings Write    (Zone permission — for redirect rulesets)',
      `${base}/rulesets`
    ),
    permissionCheck(
      headers,
      'Zone WAF Write         (Zone permission — for WAF custom rules / bot-challenge skip)',
      `${base}/rulesets/phases/http_request_firewall_custom/entrypoint`
    ),
    permissionCheck(
      headers,
      'Workers Routes Edit    (Zone permission — for custom domain routing)',
      `${base}/workers/routes`
    ),
  ];
}

async function lookupZoneChecks(
  headers: Record<string, string>,
  accountId: string
): Promise<ZoneChecks> {
  const zonesRes = await fetchWithRetry(
    `https://api.cloudflare.com/client/v4/zones?account.id=${accountId}&per_page=1`,
    { headers },
    { fetch: cliHttp.fetch, timers: cliTimers }
  );
  if (!zonesRes.ok) {
    return {
      leading: [
        {
          label: 'Zone Read              (Zone permission — list zones)',
          probe: Promise.resolve(false),
        },
      ],
      trailing: [],
    };
  }
  const zoneId = idOf(resultItems(await zonesRes.json())[0]);
  const hasZone = zoneId !== undefined && zoneId !== '';
  return {
    leading: [],
    trailing: hasZone ? zoneChecks(headers, zoneId) : [],
  };
}

async function probeAccountPermissions(
  headers: Record<string, string>,
  accountId: string
): Promise<string[]> {
  const accounts = accountChecks(headers, accountId);
  const zones = await lookupZoneChecks(headers, accountId);
  const checks = [...zones.leading, ...accounts, ...zones.trailing];
  const results = await Promise.all(checks.map((c) => c.probe));
  return checks.filter((_, i) => !results[i]).map((c) => c.label);
}

async function assertTokenActive(
  headers: Record<string, string>
): Promise<void> {
  const res = await fetchWithRetry(
    'https://api.cloudflare.com/client/v4/user/tokens/verify',
    { headers },
    { fetch: cliHttp.fetch, timers: cliTimers }
  );
  if (!res.ok) {
    throw new Error(`Cloudflare API returned HTTP ${String(res.status)}`);
  }
  const status = tokenStatus(await res.json());
  if (status !== 'active') {
    throw new Error(
      `Token status is "${status ?? 'unknown'}", expected "active"`
    );
  }
}

async function firstAccountId(
  headers: Record<string, string>
): Promise<string> {
  const res = await fetchWithRetry(
    'https://api.cloudflare.com/client/v4/accounts',
    { headers },
    { fetch: cliHttp.fetch, timers: cliTimers }
  );
  if (!res.ok) {
    throw new Error(
      `Token cannot list accounts (HTTP ${String(res.status)}) — check permissions`
    );
  }
  const accountId = idOf(resultItems(await res.json())[0]);
  if (accountId === undefined) throw new Error(NO_ACCOUNTS_ERROR);
  return accountId;
}

function missingPermissionsError(missing: readonly string[]): Error {
  return new Error(
    [
      'Token is missing permissions. Edit at:',
      'https://dash.cloudflare.com/profile/api-tokens',
      '',
      'Missing:',
      ...missing.map((p) => `  - ${p}`),
      '',
      'Tip: start with the "Edit Zone DNS" template, then add:',
      '  Zone: Zone WAF Write, Workers Routes Edit',
      '  Account: Cloudflare Pages Edit, Workers Scripts Edit,',
      '           Workers KV Storage Edit, Workers R2 Storage Edit,',
      '           Account API Tokens Edit, Account Settings Read',
      'Zone Resources → All zones  |  Account Resources → All accounts',
    ].join('\n')
  );
}

async function validateCfApiToken(input: SecretInput): Promise<void> {
  const token = input.secretValue.trim();
  try {
    const headers = cfHeaders(token);
    await assertTokenActive(headers);
    const accountId = await firstAccountId(headers);
    const missing = await probeAccountPermissions(headers, accountId);
    if (missing.length > 0) throw missingPermissionsError(missing);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Token')) throw e;
    if (e instanceof Error && e.message.startsWith('Cloudflare')) throw e;
    throw new Error(
      `Cloudflare API unreachable: ${e instanceof Error ? e.message : String(e)}`
    );
  }
}

export const CLOUDFLARE_API_TOKEN = new Secret({
  name: 'CLOUDFLARE_API_TOKEN',
  hint: [
    'https://dash.cloudflare.com/profile/api-tokens → Create Token',
    'Start with the "Edit Zone DNS" template, then add:',
    '  Zone permissions:    DNS Edit, Zone Settings Write, Zone WAF Write,',
    '                       Workers Routes Edit',
    '  Account permissions: Cloudflare Pages Edit, Workers Scripts Edit,',
    '                       Workers KV Storage Edit, Workers R2 Storage Edit,',
    '                       Account API Tokens Edit, Account Settings Read',
    'Zone Resources: All zones  |  Account Resources: All accounts',
    'R2 Storage Edit creates buckets; Account API Tokens Edit mints S3 keys.',
  ].join('\n'),
  validate: validateCfApiToken,
});
