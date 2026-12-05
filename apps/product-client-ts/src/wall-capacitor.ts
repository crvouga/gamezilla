import type { PlatformPorts } from '@libs/app-root-client-ts/wall-client-env';
import { webOrigin } from '@libs/product-identity-shared-ts/brand-hosts';
import { createCapacitorPlatform } from '@pkgs/device-capacitor-client-ts/wall-capacitor';
import { localLink } from './mobile-links';

export async function createPlatformPorts(): Promise<PlatformPorts> {
  const origin = webOrigin();
  const platform = await createCapacitorPlatform({
    callbackUrl: origin + '/sso-callback',
    route: (href) => localLink(href, origin),
  });
  return {
    ...platform,
    hostedBillingAvailable: false,
  };
}
