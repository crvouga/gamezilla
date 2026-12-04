import type { Probe } from './import-boundary-layer-probes';

export const POLICY_PROBES: readonly Probe[] = [
  {
    path: 'libs/zz-client-ts/src/screen.tsx',
    source: "import Stripe from 'stripe';",
    message:
      'Product code knows billing only through the @pkgs/billing-root-shared-ts',
  },
  {
    path: 'pkgs/billing-root-shared-ts/src/port.ts',
    source:
      "export { STRIPE_PROVIDER } from '@pkgs/billing-stripe-server-ts/stripe-provider';",
    message:
      'Product code knows billing only through the @pkgs/billing-root-shared-ts',
  },
  {
    path: 'libs/zz-server-ts/src/port-route.ts',
    source:
      "import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/membership';",
    message: null,
  },
  {
    path: 'libs/zz-harness-ts/src/provider-driver.ts',
    source:
      "import { createStripeClient } from '@pkgs/billing-stripe-server-ts/stripe-client';",
    message: null,
  },
  {
    path: 'apps/product-api-ts/src/product-server.ts',
    source:
      "import { createPaddleMembershipBillingFromSecretStore } from '@pkgs/billing-paddle-shared-ts/paddle-membership';",
    message: null,
  },
  {
    path: 'libs/zz-client-ts/src/gate.tsx',
    source:
      "import { useIsSignedIn } from '@libs/auth-client-ts/access-facts';",
    message: 'Only @libs/permissions reads sign-in state',
  },
  {
    path: 'libs/permissions-client-ts/src/facts.ts',
    source:
      "import { useIsSignedIn } from '@libs/auth-client-ts/access-facts';",
    message: null,
  },
  {
    path: 'libs/zz-client-ts/src/plan.ts',
    source: "import { ROLE } from '@libs/permissions-shared-ts/access-model';",
    message: 'Roles, plans and access facts are private to @libs/permissions',
  },
  {
    path: 'libs/zz-client-ts/tests/plan.test.ts',
    source: "import { ROLE } from '@libs/permissions-shared-ts/access-model';",
    message: null,
  },
  {
    path: 'libs/app-root-server-ts/src/create-server.ts',
    source:
      "import { DEFAULT_PERMISSION_POLICY } from '@libs/permissions-shared-ts/access-model';",
    message: null,
  },
  {
    path: 'libs/zz-shared-ts/src/act-mutation.ts',
    source: 'export const guest = (env: { isAnon: boolean }) => env.isAnon;',
    message: 'Sign-in state and membership are read only by auth, billing',
  },
  {
    path: 'libs/zz-client-ts/src/banner.tsx',
    source: 'export const show = (signedIn: boolean) => !signedIn;',
    message: 'Sign-in state and membership are read only by auth, billing',
  },
  {
    path: 'libs/zz-client-ts/src/member-query.ts',
    source:
      'export const q = `\n  SELECT status\n  FROM billing_subscriptions\n`;',
    message: 'Sign-in state and membership are read only by auth, billing',
  },
  {
    path: 'libs/auth-client-ts/src/session.ts',
    source: 'export const guest = (env: { isAnon: boolean }) => env.isAnon;',
    message: null,
  },
  {
    path: 'libs/zz-client-ts/src/actor.ts',
    source: 'export const who = (env: { actorId: string }) => env.actorId;',
    message: null,
  },
  {
    path: 'libs/zz-client-ts/src/sign-in.tsx',
    source:
      "import { createInhouseAuthClient } from '@pkgs/auth-inhouse-client-ts/create-inhouse-auth-client';",
    message: 'Product code knows auth only through the @pkgs/auth port',
  },
  {
    path: 'libs/zz-server-ts/src/me-route.ts',
    source: "import { clerkClient } from '@clerk/backend';",
    message: 'Product code knows auth only through the @pkgs/auth port',
  },
  {
    path: 'libs/zz-server-ts/src/admin.ts',
    source: "const admin = await import('firebase-admin/auth');",
    message: 'Product code knows auth only through the @pkgs/auth port',
  },
  {
    path: 'pkgs/auth-root-shared-ts/src/port.ts',
    source:
      "export { INHOUSE_AUTH_PROVIDER } from '@pkgs/auth-inhouse-server-ts/inhouse-auth-provider';",
    message: 'Product code knows auth only through the @pkgs/auth port',
  },
  {
    path: 'libs/zz-server-ts/src/me-port-route.ts',
    source:
      "import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';",
    message: null,
  },
  {
    path: 'libs/runtime-server-ts/src/app-auth-provider.ts',
    source:
      "import { INHOUSE_AUTH_PROVIDER } from '@pkgs/auth-inhouse-server-ts/inhouse-auth-provider';",
    message: null,
  },
  {
    path: 'libs/zz-harness-ts/src/idp-driver.ts',
    source:
      "import { IdpRepository } from '@pkgs/auth-inhouse-server-ts/idp-repository';",
    message: null,
  },
  {
    path: 'pkgs/zz/tests/unpinned.test.ts',
    source: 'fc.assert(fc.property(fc.nat(), (n) => n >= 0));',
    message: 'Run properties through assertProperty',
  },
  {
    path: 'pkgs/zz/tests/sampled.test.ts',
    source: 'const [x] = fc.sample(fc.nat(), 1);',
    message: 'Run properties through assertProperty',
  },
  {
    path: 'pkgs/zz/tests/pinned.test.ts',
    source: "assertProperty('n', fc.property(fc.nat(), (n) => n >= 0));",
    message: null,
  },
  {
    path: 'pkgs/property-shared-ts/src/zz.ts',
    source: 'fc.assert(property, params);',
    message: null,
  },
  {
    path: 'pkgs/zz/tests/aliased.test.ts',
    source: "import { assert as run } from 'fast-check';",
    message: 'importing fast-check',
  },
  {
    path: 'pkgs/zz/tests/arbitraries.test.ts',
    source: "import { type Arbitrary } from 'fast-check';",
    message: null,
  },
  {
    path: 'pkgs/zz/tests/skip.test.ts',
    source: "test.skip('x', () => {});",
    message: 'Skipped tests are banned',
  },
  {
    path: 'pkgs/zz/tests/todo.test.ts',
    source: "it.todo('x');",
    message: 'Skipped tests are banned',
  },
  {
    path: 'pkgs/zz/tests/conditional.test.ts',
    source: "describe.if(ok)('x', () => {});",
    message: 'Skipped tests are banned',
  },
  {
    path: 'pkgs/zz/tests/only.test.ts',
    source: "test.only('x', () => {});",
    message: 'Focused tests are banned',
  },
  {
    path: 'pkgs/zz/tests/failing.test.ts',
    source: "test.failing('x', () => {});",
    message: 'Expected-failure tests are banned',
  },
  {
    path: 'pkgs/zz/tests/plain.test.ts',
    source: "test('x', () => {});",
    message: null,
  },
  {
    path: 'libs/zz/src/monotonic-default.ts',
    source: 'const clock = monotonicClock;',
    message: 'monotonicClock only in tests',
  },
  {
    path: 'pkgs/zz/tests/virtual.test.ts',
    source: 'harness.timers.setTimeout(done, 30);',
    message: null,
  },
  {
    path: 'pkgs/zz/tests/broker.contract.test.ts',
    source: 'const clock = wallClock;',
    message: null,
  },
];
