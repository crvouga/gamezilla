import type { CapacitorConfig } from '@capacitor/cli';
import identity from '../../libs/product-identity/product-identity.json';

const config: CapacitorConfig = {
  appId: 'app.' + identity.technical.namespace + '.mobile',
  appName: identity.brand.name,
  webDir: 'dist-mobile',
  backgroundColor: identity.brand.backgroundColor,
  plugins: { SystemBars: { initialViewportFitValueHint: 'cover' } },
  server: { hostname: 'localhost', androidScheme: 'https' },
  android: { allowMixedContent: false, webContentsDebuggingEnabled: false },
  ios: { allowsLinkPreview: false, contentInset: 'never', webContentsDebuggingEnabled: false },
};
export default config;
