import { reloadApp } from '@libs/app-root-shared-ts/reload-app';
import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';
import { AppUpdateRequiredBannerView } from './app-update-required-view';
import { useSyncStatus } from './sync-status-context';

export function AppUpdateRequiredBanner(): JSX.Element {
  const syncStatus = useSyncStatus();
  const [dismissed, setDismissed] = createSignal(false);
  return (
    <AppUpdateRequiredBannerView
      visible={syncStatus().upgradeRequired && !dismissed()}
      onDismiss={() => setDismissed(true)}
      onUpdate={() => reloadApp()}
    />
  );
}
