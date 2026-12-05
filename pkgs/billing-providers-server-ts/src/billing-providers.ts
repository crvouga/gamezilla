import { PADDLE_MEMBERSHIP_PROVIDER } from '@pkgs/billing-paddle-shared-ts/provider-module';
import type {
  MembershipProviderEnv,
  MembershipProviderModule,
} from '@pkgs/billing-root-shared-ts/provider-module';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import {
  APPLE_MEMBERSHIP_PROVIDER,
  GOOGLE_MEMBERSHIP_PROVIDER,
} from '@pkgs/billing-store-server-ts/provider-modules';
import { STRIPE_MEMBERSHIP_PROVIDER } from '@pkgs/billing-stripe-server-ts/provider-module';
import type { SecretStore } from '@pkgs/secret-store-shared-ts/interface';

export const MEMBERSHIP_PROVIDER_MODULES: readonly MembershipProviderModule[] =
  [
    STRIPE_MEMBERSHIP_PROVIDER,
    PADDLE_MEMBERSHIP_PROVIDER,
    APPLE_MEMBERSHIP_PROVIDER,
    GOOGLE_MEMBERSHIP_PROVIDER,
  ];

export function membershipSecretReader(
  secretStore: SecretStore
): MembershipProviderEnv['readSecret'] {
  return async (name) => {
    const raw = (await secretStore.getOptional(name))?.readSecretValue();
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    return trimmed.length > 0 ? trimmed : null;
  };
}

export class MembershipProviderConfigError extends Error {
  constructor(provider: string, cause: unknown) {
    super(
      `billing provider ${provider}: ${cause instanceof Error ? cause.message : String(cause)}`
    );
    this.name = 'MembershipProviderConfigError';
  }
}

export async function createConfiguredMembershipProviders(args: {
  readonly env: MembershipProviderEnv;
  readonly chooseCheckout: (configured: readonly string[]) => string | null;
  readonly modules?: readonly MembershipProviderModule[];
}): Promise<MembershipProviders | null> {
  const modules = args.modules ?? MEMBERSHIP_PROVIDER_MODULES;
  const built = await Promise.all(
    modules.map(async (module) => {
      try {
        return await module.create(args.env);
      } catch (error) {
        throw new MembershipProviderConfigError(module.provider, error);
      }
    })
  );
  const configured = built.filter((billing) => billing !== null);
  const checkout = args.chooseCheckout(configured.map((b) => b.provider));
  return checkout === null
    ? null
    : createMembershipProviders({ all: configured, checkout });
}
