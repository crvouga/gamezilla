import type { PlatformPorts } from '@libs/app-root-client-ts/wall-client-env';
import { webOrigin } from '@libs/product-identity-shared-ts/brand-hosts';
import { capacitorDevice } from '@pkgs/device-client-ts/wall-capacitor';
import { capacitorNavigation } from '@pkgs/device-client-ts/wall-capacitor-navigation';
import { nativeStorage } from '@pkgs/device-client-ts/wall-capacitor-storage';
import { localLink } from './mobile-links';

export async function createPlatformPorts(): Promise<PlatformPorts> {
  const origin = webOrigin();
  const [device, navigation] = await Promise.all([
    capacitorDevice(),
    capacitorNavigation({
      callbackUrl: origin + '/sso-callback',
      route: (href) => localLink(href, origin),
    }),
  ]);
  return {
    ...device,
    ...navigation,
    secureStorage: nativeStorage(),
    hostedBillingAvailable: false,
  };
}
