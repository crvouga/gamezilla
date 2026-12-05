import type { CapacitorConfig } from '@capacitor/cli';
import { androidApplicationId } from '@libs/product-identity-shared-ts/mobile-identity';
import { PRODUCT as identity } from '@libs/product-identity-shared-ts/product-identity';

const config: CapacitorConfig = {
  appId: androidApplicationId(identity),
  appName: identity.brand.name,
  webDir: 'dist-mobile',
  backgroundColor: identity.brand.backgroundColor,
  plugins: { SystemBars: { initialViewportFitValueHint: 'cover' } },
  server: { hostname: 'localhost', androidScheme: 'https' },
  android: { allowMixedContent: false, webContentsDebuggingEnabled: false },
  ios: {
    allowsLinkPreview: false,
    contentInset: 'never',
    webContentsDebuggingEnabled: false,
  },
};
export default config;
