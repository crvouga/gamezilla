// @io-wall-ok clock timers random network environment
import { cliHttp } from './cli-io';
import { cfHeaders, HEX32_RE } from './cloudflare';
import type { SecretInput } from './secret';
import { Secret } from './secret';

const REPORTED_PREFIXES = ['Account', 'Token', 'Cloudflare'];

function isReportedFailure(e: unknown): boolean {
  return (
    e instanceof Error &&
    REPORTED_PREFIXES.some((prefix) => e.message.startsWith(prefix))
  );
}

function accountStatusError(status: number): Error {
  if (status === 404) return new Error('Account not found — check the ID');
  if (status === 403) {
    return new Error('Token does not have access to this account');
  }
  return new Error(`Cloudflare API returned HTTP ${String(status)}`);
}

function resolveApiToken(input: SecretInput): string | undefined {
  const token =
    input.secrets.get('CLOUDFLARE_API_TOKEN')?.trim() ||
    process.env['CLOUDFLARE_API_TOKEN']?.trim();
  return token === undefined || token.length === 0 ? undefined : token;
}

async function checkAccountReachable(
  accountId: string,
  token: string
): Promise<void> {
  try {
    const res = await cliHttp.fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}`,
      { headers: cfHeaders(token) }
    );
    if (!res.ok) throw accountStatusError(res.status);
  } catch (e) {
    if (isReportedFailure(e)) throw e;
  }
}

async function validateCfAccountId(input: SecretInput): Promise<void> {
  const accountId = input.secretValue.trim();
  if (!HEX32_RE.test(accountId)) {
    throw new Error('Must be a 32-character hex string');
  }
  const token = resolveApiToken(input);
  if (token === undefined) return;
  await checkAccountReachable(accountId, token);
}

export const CLOUDFLARE_ACCOUNT_ID = new Secret({
  name: 'CLOUDFLARE_ACCOUNT_ID',
  hint: 'https://dash.cloudflare.com/ → pick any zone → Overview sidebar → Account ID',
  validate: validateCfAccountId,
});
