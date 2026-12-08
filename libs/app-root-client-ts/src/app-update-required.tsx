import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { reloadApp } from '@libs/app-root-shared-ts/reload-app';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { useSyncStatus } from './sync-status-context';

const AppUpdateRequiredBannerView = deferredComponent(
  () => import('./app-update-required-view'),
  'AppUpdateRequiredBannerView',
  { fallback: () => null }
);

export function AppUpdateRequiredBanner(): JSX.Element {
  const env = useOptionalClientEnv();
  const syncStatus = useSyncStatus();
  const [dismissed, setDismissed] = createSignal(false);
  const visible = (): boolean => syncStatus().upgradeRequired && !dismissed();
  return (
    <Show when={visible()}>
      <AppUpdateRequiredBannerView
        visible
        onDismiss={() => setDismissed(true)}
        onUpdate={() => (env !== undefined ? env.hardReload('/') : reloadApp())}
      />
    </Show>
  );
}
