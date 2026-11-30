import { NAMESPACE } from '@libs/product-identity-shared-ts/product-identity';

export const HARNESS_AUTH_SECRET = 'harness-auth-secret-0123456789abcdef012345';

export const HARNESS_SERVER_URL = 'http://harness.local';

export const HARNESS_SQLITE_DATABASE_URL = 'sqlite://harness';

export const HARNESS_IDP_URL = 'http://idp.harness';

export const HARNESS_GOOGLE_CLIENT_ID = 'harness.apps.googleusercontent.com';
export const HARNESS_GOOGLE_CLIENT_SECRET = 'harness-google-client-secret';

export const HARNESS_APPLE_IDP_URL = 'http://appleid.harness';

export const HARNESS_APPLE_CLIENT_ID = `harness.${NAMESPACE}.signin`;
export const HARNESS_APPLE_TEAM_ID = 'SIMTEAM001';
export const HARNESS_APPLE_KEY_ID = 'SIMKEY0001';

export const HARNESS_BILLING_URL = 'http://billing.harness';

export const HARNESS_FIRST_BILLING_PROVIDER = 'stripe';

export function harnessBillingOrigin(provider: string): string {
  return provider === HARNESS_FIRST_BILLING_PROVIDER
    ? HARNESS_BILLING_URL
    : `http://${provider}.billing.harness`;
}

export function isHarnessBillingOrigin(origin: string): boolean {
  return (
    origin === HARNESS_BILLING_URL ||
    /^http:\/\/[a-z][a-z0-9-]*\.billing\.harness$/.test(origin)
  );
}

export const HARNESS_BILLING_SECRET_KEY = 'sk_test_harness';

export const STACK_BILLING_TEST_KEY = 'sk_test_localhost_stack';
