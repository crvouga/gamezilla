import { Handles } from '@libs/test-ids-shared-ts/handles';
import { DesignSystemCommands } from '@pkgs/design-system-client-ts/design-system-commands';
import { bugReportCommand } from '@pkgs/feedback-client-ts/request-bug-report';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { CommandPalette } from '@pkgs/ui-root-client-ts/command-palette';
import {
  GaugeIcon,
  WifiIcon,
  WifiOffIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { useRegisterCommands } from '@pkgs/ui-root-client-ts/register-command';
import type { Command } from '@pkgs/ui-root-client-ts/types';
import type { JSX } from '@solidjs/web';
import { DEV_INSPECTOR_ENABLED } from './dev-inspector-enabled';

import { useOfflinePreference } from './offline-preference';
import { usePerfHudPreference } from './perf-hud-preference';

const NAV_TARGETS: readonly {
  readonly href: string;
  readonly title: string;
}[] = [
  { href: '/', title: 'Spaces' },
  { href: '/search', title: 'Search' },
  { href: '/notifications', title: 'Notifications' },
  { href: '/profile', title: 'Profile' },
  { href: '/more', title: 'Settings' },
  { href: '/more/performance', title: 'Performance' },
  { href: '/more/about', title: 'About' },
  { href: '/more/account', title: 'Account' },
  { href: '/more/billing', title: 'Billing' },
  { href: '/more/sync', title: 'Sync' },
  { href: '/more/troubleshooting', title: 'Connection status' },
  ...(DEV_INSPECTOR_ENABLED
    ? [
        { href: '/client/sql', title: 'Client SQL' },
        { href: '/client/events', title: 'Client events' },
      ]
    : []),
];

function NavigationCommands(): JSX.Element {
  const { t } = useLingui();
  const router = useRouter();
  useRegisterCommands(() =>
    NAV_TARGETS.map(
      (node): Command => ({
        id: `nav:${node.href}`,
        title: t`Go to ${node.title}`,
        category: t`Navigation`,
        run: () => {
          router.push(node.href);
        },
      })
    )
  );
  return null;
}

function PerformanceCommands(): JSX.Element {
  const { t } = useLingui();
  const { enabled, setEnabled } = usePerfHudPreference();
  useRegisterCommands(() => [
    {
      id: 'perf-hud-show',
      title: t`Show performance monitor`,
      category: t`Developer`,
      icon: GaugeIcon,
      keywords: [t`fps`, t`inp`, t`jank`, t`hud`, t`perf`],
      visible: !enabled(),
      run: () => setEnabled(true),
    },
    {
      id: 'perf-hud-hide',
      title: t`Hide performance monitor`,
      category: t`Developer`,
      icon: GaugeIcon,
      keywords: [t`fps`, t`inp`, t`jank`, t`hud`, t`perf`],
      visible: enabled(),
      run: () => setEnabled(false),
    },
  ]);
  return null;
}

function BugReportCommands(): JSX.Element {
  const { t } = useLingui();
  useRegisterCommands(() => [
    bugReportCommand({ title: t`Send feedback`, category: t`Help` }),
  ]);
  return null;
}

function NetworkCommands(): JSX.Element {
  const { t } = useLingui();
  const { offline, setOffline } = useOfflinePreference();
  useRegisterCommands(() => [
    {
      id: 'network-work-offline',
      title: t`Work offline`,
      category: t`Connectivity`,
      icon: WifiOffIcon,
      keywords: [t`offline`, t`disconnect`, t`network`],
      visible: !offline(),
      run: () => setOffline(true),
    },
    {
      id: 'network-work-online',
      title: t`Work online`,
      category: t`Connectivity`,
      icon: WifiIcon,
      keywords: [t`online`, t`connect`, t`network`],
      visible: offline(),
      run: () => setOffline(false),
    },
  ]);
  return null;
}

export function AppCommands(): JSX.Element {
  return (
    <>
      <NavigationCommands />
      <DesignSystemCommands />
      <PerformanceCommands />
      <NetworkCommands />
      <BugReportCommands />
    </>
  );
}

export function AppCommandPalette(): JSX.Element {
  return (
    <>
      <AppCommands />
      <CommandPalette
        dataSet={{ testid: Handles.commandPalette }}
        inputDataSet={{ testid: Handles.commandPaletteInput }}
      />
    </>
  );
}
