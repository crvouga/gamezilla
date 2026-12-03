import { useClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { ConfigServiceProvider } from '@libs/auth-client-ts/config-service-context';
import {
  AppLifecycleProvider,
  ClipboardProvider,
  HapticsProvider,
} from '@pkgs/device-client-ts/solid';
import { OriginAvailabilityProvider } from '@pkgs/http-client-client-ts/solid';
import { LoggerProvider } from '@pkgs/logger-client-ts/solid';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import {
  SecureStorageProvider,
  SecureStorageStoreProvider,
} from '@pkgs/secure-storage-root-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { originAvailabilityFor } from './origin-availability-for-env';

export function AppInfrastructureProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const env = useClientEnv();
  const logger = createLogger({ name: 'client', now: env.clock.now });
  return (
    <SecureStorageProvider value={env.secureStorage.storage}>
      <SecureStorageStoreProvider value={env.secureStorage}>
        <LoggerProvider value={logger}>
          <ConfigServiceProvider value={{ getApiUrl: () => env.serverUrl }}>
            <OriginAvailabilityProvider value={originAvailabilityFor(env)}>
              <ClipboardProvider value={env.clipboard}>
                <HapticsProvider value={env.haptics}>
                  <AppLifecycleProvider value={env.lifecycle}>
                    {props.children}
                  </AppLifecycleProvider>
                </HapticsProvider>
              </ClipboardProvider>
            </OriginAvailabilityProvider>
          </ConfigServiceProvider>
        </LoggerProvider>
      </SecureStorageStoreProvider>
    </SecureStorageProvider>
  );
}
