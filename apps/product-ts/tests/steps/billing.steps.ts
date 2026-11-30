// @io-wall-ok

import { expect } from 'bun:test';
import { isProductionEnv } from '@libs/infra-shared-ts/env-file';
import { SECRETS } from '@libs/secrets-server-ts/registry';
import { validateSecretOrError } from '@libs/secrets-shared-ts/secret';
import { PaddleSecretKeys } from '@pkgs/billing-paddle-shared-ts/secret-keys';
import { StripeSecretKeys } from '@pkgs/billing-stripe-shared-ts/secret-keys';
import { Then } from './define';
import { liveSecretOrEmpty, liveSecrets } from './live-secrets';

const LIVE_PREFIX: ReadonlyArray<readonly [string, string]> = [
  [StripeSecretKeys.secretKey, 'sk_live_'],
  [StripeSecretKeys.publishableKey, 'pk_live_'],
  [PaddleSecretKeys.apiKey, 'pdl_live_'],
];

const PAYMENT_KEYS = [StripeSecretKeys.secretKey, PaddleSecretKeys.apiKey];

Then('people can pay for Plus', async (w) => {
  const secrets = await liveSecrets(w);
  const verdicts: string[] = [];
  for (const secret of SECRETS.filter((s) => PAYMENT_KEYS.includes(s.name))) {
    const value = secrets.get(secret.name)?.trim() ?? '';
    if (value.length === 0) {
      verdicts.push(`${secret.name}: not set`);
      continue;
    }
    const error = await validateSecretOrError(secret, {
      env: w.env,
      secretValue: value,
      secrets,
    });
    verdicts.push(`${secret.name}: ${error === null ? 'ok' : String(error)}`);
  }
  expect(
    verdicts.some((verdict) => verdict.endsWith(': ok')),
    `no payment vendor accepts this environment: ${verdicts.join('; ')}`
  ).toBe(true);
});

Then(
  'payments in this environment are real exactly when it is a production environment',
  async (w) => {
    const live = isProductionEnv(w.env);
    const wrongMode: string[] = [];
    for (const [name, prefix] of LIVE_PREFIX) {
      const value = await liveSecretOrEmpty(w, name);
      if (value.length > 0 && value.startsWith(prefix) !== live) {
        wrongMode.push(name);
      }
    }
    expect(
      wrongMode,
      `expected ${live ? 'live' : 'test/sandbox'} keys in ${w.env.env}`
    ).toEqual([]);
  }
);
