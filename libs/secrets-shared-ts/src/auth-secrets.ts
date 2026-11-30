// @io-wall-ok

import { cliCreateId, cliHttp } from './cli-io';
import {
  exchangeUnissuedGoogleCode,
  googleRedirectUri,
} from './google-oauth-client';
import type { SecretInput } from './secret';
import { requireNonEmpty, Secret } from './secret';

const MIN_AUTH_SECRET_LENGTH = 32;

async function validateAuthSecret(input: SecretInput): Promise<void> {
  const v = input.secretValue.trim();
  requireNonEmpty(v, 'AUTH_SECRET');
  if (v.length < MIN_AUTH_SECRET_LENGTH) {
    throw new Error(
      `AUTH_SECRET must be at least ${String(MIN_AUTH_SECRET_LENGTH)} characters`
    );
  }
}

async function validateSyntheticMonitorToken(
  input: SecretInput
): Promise<void> {
  const v = input.secretValue.trim();
  requireNonEmpty(v, 'SYNTHETIC_MONITOR_TOKEN');
  if (v.length < MIN_AUTH_SECRET_LENGTH) {
    throw new Error(
      `SYNTHETIC_MONITOR_TOKEN must be at least ${String(MIN_AUTH_SECRET_LENGTH)} characters`
    );
  }
}

async function validateGoogleClientId(input: SecretInput): Promise<void> {
  requireNonEmpty(input.secretValue, 'WEB_CLIENT_GOOGLE_CLIENT_ID');
}

/**
 * Google must accept the secret with the stored client id at the Worker's
 * callback. Until the client id is stored there is nothing to pair it with.
 */
async function validateGoogleClientSecret(input: SecretInput): Promise<void> {
  const clientSecret = input.secretValue.trim();
  requireNonEmpty(clientSecret, 'WEB_CLIENT_GOOGLE_CLIENT_SECRET');
  const clientId =
    input.secrets.get(WEB_CLIENT_GOOGLE_CLIENT_ID.name)?.trim() ?? '';
  if (clientId.length === 0) return;
  let verdict: Awaited<ReturnType<typeof exchangeUnissuedGoogleCode>>;
  try {
    verdict = await exchangeUnissuedGoogleCode({
      http: cliHttp,
      clientId,
      clientSecret,
      redirectUri: googleRedirectUri(input.env),
      code: `unissued-${cliCreateId()}`,
    });
  } catch (e) {
    throw new Error(
      `Google unreachable: ${e instanceof Error ? e.message : String(e)}`
    );
  }
  if (!verdict.recognised) throw new Error(verdict.reason);
}

export const AUTH_SECRET = new Secret({
  name: 'AUTH_SECRET',
  hint: 'IdP signing secret (≥32 chars)',
  pushToApiWorker: true,
  managedBy: 'tofu',
  validate: validateAuthSecret,
});

/**
 * Bearer secret the synthetic journeys (`@apps/product-ts#health`) trade for a
 * session as the fixed synthetic-monitor user. The Worker reads it to enable
 * the hidden sign-in route; the health runner reads it to call that route.
 */
export const SYNTHETIC_MONITOR_TOKEN = new Secret({
  name: 'SYNTHETIC_MONITOR_TOKEN',
  hint: 'Synthetic-monitor sign-in bearer (≥32 chars)',
  pushToApiWorker: true,
  managedBy: 'tofu',
  validate: validateSyntheticMonitorToken,
});

export const WEB_CLIENT_GOOGLE_CLIENT_ID = new Secret({
  name: 'WEB_CLIENT_GOOGLE_CLIENT_ID',
  hint: 'Google OAuth web client id',
  pushToApiWorker: true,
  validate: validateGoogleClientId,
});

export const WEB_CLIENT_GOOGLE_CLIENT_SECRET = new Secret({
  name: 'WEB_CLIENT_GOOGLE_CLIENT_SECRET',
  hint: 'Google OAuth web client secret',
  pushToApiWorker: true,
  validate: validateGoogleClientSecret,
});
