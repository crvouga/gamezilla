import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import type { HarnessBillingProviders } from './billing';
import type { HarnessIdps } from './idp';

export type HarnessEmulator = {
  readonly id: string;
  readonly title: string;
  readonly origin: string;
  readonly fetch: ServerHttp;
};

export const HARNESS_EMULATOR_DASHBOARD_PATH = '/__admin/ui';

export function harnessEmulators(args: {
  readonly idps: HarnessIdps;
  readonly billing: HarnessBillingProviders | null;
  readonly shared: readonly HarnessEmulator[];
}): readonly HarnessEmulator[] {
  return [
    {
      id: 'google',
      title: 'Google sign-in',
      origin: args.idps.google.origin,
      fetch: args.idps.google.fetch,
    },
    {
      id: 'apple',
      title: 'Apple sign-in',
      origin: args.idps.apple.origin,
      fetch: args.idps.apple.fetch,
    },
    ...(args.billing?.all() ?? []).map((provider) => ({
      id: provider.id,
      title: `Payments (${provider.id})`,
      origin: provider.origin,
      fetch: provider.fetch,
    })),
    ...args.shared,
  ];
}
