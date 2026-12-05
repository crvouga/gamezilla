// @io-wall-ok clock timers random network environment
import { cliHttp } from './cli-io';
import type { SecretInput } from './secret';
import { requireNonEmpty, Secret } from './secret';

export const TURBO_API = 'https://api.vercel.com';

export const TURBO_TEAM = 'crvougas-projects';

async function validateTurboToken(input: SecretInput): Promise<void> {
  const value = input.secretValue.trim();
  requireNonEmpty(value, 'TURBO_TOKEN');
  try {
    const res = await cliHttp.fetch(
      `${TURBO_API}/v8/artifacts/status?slug=${TURBO_TEAM}`,
      { headers: { Authorization: `Bearer ${value}` } }
    );
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `Vercel Remote Cache rejected TURBO_TOKEN — HTTP ${String(res.status)}. ` +
          `Set TURBO_TOKEN to a Vercel access token scoped to ${TURBO_TEAM} ` +
          '(GitHub Secrets via `gh secret set TURBO_TOKEN`; never commit).'
      );
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Vercel')) throw e;
    if (e instanceof Error && e.message.startsWith('TURBO_TOKEN')) throw e;
  }
}

export const TURBO_TOKEN = new Secret({
  name: 'TURBO_TOKEN',
  hint: `Vercel access token for the ${TURBO_TEAM} Remote Cache`,
  validate: validateTurboToken,
});
