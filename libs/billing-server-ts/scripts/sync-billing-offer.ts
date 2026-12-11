// @io-wall-ok process environment
import { syncBillingOffer } from '@libs/billing-shared-ts/sync-billing-offer';
import { isProductionEnv } from '@libs/infra-shared-ts/env-file';
import { LOCAL_SECRETS_ENV, secretsEnv } from '@libs/infra-shared-ts/envs';
import {
  MEMBERSHIP_PROVIDER_MODULES,
  membershipSecretReader,
} from '@pkgs/billing-providers-server-ts/billing-providers';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { createBillingScriptSecretStore } from './billing-script-secret-store';

const log = createLogger({ name: 'billing sync', now: wallClock.now });
const cliHttp = createGlobalHttpClient();

await syncBillingOffer({
  production: isProductionEnv(
    secretsEnv(process.env['SECRETS_ENV']?.trim() || LOCAL_SECRETS_ENV)
  ),
  createSecretReader: async () =>
    membershipSecretReader(
      await createBillingScriptSecretStore({
        fetchFn: cliHttp.fetch.bind(cliHttp),
        now: wallClock.now,
      })
    ),
  modules: MEMBERSHIP_PROVIDER_MODULES,
  now: wallClock.now,
  fetch: cliHttp.fetch.bind(cliHttp),
  log,
}).catch((e: unknown) => {
  console.error(
    '[billing sync] failed',
    e instanceof Error ? e.message : String(e)
  );
  process.exit(1);
});
