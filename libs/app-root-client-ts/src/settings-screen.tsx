import { APP_VERSION } from '@libs/app-root-shared-ts/app-metadata';
import { useCan } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import {
  bugReportsOf,
  requestBugReport,
} from '@pkgs/feedback-client-ts/request-bug-report';
import { useSoundsPreference } from '@pkgs/sounds-client-ts/solid';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { type Accessor, createSignal, onCleanup } from 'solid-js';
import { useOfflinePreference } from './offline-preference';
import { SettingsScreenView } from './settings-screen-view';

import { createConnectivity } from './use-connectivity';

const PERCENT = 100;

type Source<T> = { state(): T; subscribe(listener: () => void): () => void };

function useBugReporting<T>(
  source: Source<T> | undefined,
  absent: T
): Accessor<T> {
  const [value, setValue] = createSignal<{ readonly current: T }>({
    current: source ? source.state() : absent,
  });
  if (source) {
    onCleanup(source.subscribe(() => setValue({ current: source.state() })));
  }
  return () => value().current;
}

/** `/more`: wires `SettingsScreenView` to preferences and permissions. */
export function SettingsScreen(): JSX.Element {
  const router = useRouter();
  const connectivity = createConnectivity();
  const canViewBilling = useCan(PERMISSION.billingView);
  const { muted, setMuted, masterVolume, setMasterVolume } =
    useSoundsPreference();
  const { offline, setOffline } = useOfflinePreference();
  const bugReports = bugReportsOf();
  const bugReport = useBugReporting(bugReports?.controller, null);
  const shake = useBugReporting(bugReports?.shake, 'unavailable');
  return (
    <SettingsScreenView
      muted={muted()}
      onMutedChange={setMuted}
      volume={Math.round(masterVolume() * PERCENT)}
      onVolumeChange={(percent) => setMasterVolume(percent / PERCENT)}
      offline={offline()}
      connectivity={connectivity.status()}
      canViewBilling={canViewBilling()}
      version={APP_VERSION}
      bugReportsWaiting={bugReport()?.waiting ?? 0}
      shakeToReport={shake()}
      onShakeToReportChange={(on) =>
        void (on ? bugReports?.shake.turnOn() : bugReports?.shake.turnOff())
      }
      onAllowShakeToReport={() => void bugReports?.shake.allow()}
      onReportBug={() => requestBugReport()}
      onOfflineChange={setOffline}
      onNavigate={(href) => router.push(href)}
    />
  );
}
