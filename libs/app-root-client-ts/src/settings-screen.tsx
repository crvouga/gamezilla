import { APP_VERSION } from '@libs/app-root-shared-ts/app-metadata';
import { useCan } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import {
  bugReportsOf,
  requestBugReport,
} from '@pkgs/feedback-client-ts/request-bug-report';
import { useOptionalTts } from '@pkgs/tts-root-client-ts/solid';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { type Accessor, createSignal, onCleanup } from 'solid-js';
import { useOfflinePreference } from './offline-preference';
import { SettingsScreenView } from './settings-screen-view';

import { createConnectivity } from './use-connectivity';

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
  const coach = useOptionalTts();
  const connectivity = createConnectivity();
  const canViewBilling = useCan(PERMISSION.billingView);
  const { offline, setOffline } = useOfflinePreference();
  const bugReports = bugReportsOf();
  const bugReport = useBugReporting(bugReports?.controller, null);
  return (
    <SettingsScreenView
      coach={coach?.progress()}
      repairCoach={coach?.repair}
      offline={offline()}
      connectivity={connectivity.status()}
      canViewBilling={canViewBilling()}
      version={APP_VERSION}
      bugReportsWaiting={bugReport()?.waiting ?? 0}
      onReportBug={() => requestBugReport()}
      onOfflineChange={setOffline}
      onNavigate={(href) => router.push(href)}
    />
  );
}
