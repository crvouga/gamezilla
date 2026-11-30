/** @jsxImportSource @solidjs/web */

import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import {
  GaugeIcon,
  RefreshCwIcon,
  SlidersHorizontalIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import type { Href } from '@pkgs/ui-root-shared-ts/href';
import type { JSX } from '@solidjs/web';
import { type Accessor, For } from 'solid-js';

const ROW_ICON_SIZE = 20;

type TroubleshootingRow = {
  readonly title: string;
  readonly caption: string;
  readonly value?: string | undefined;
  readonly icon: IconComponent;
  readonly href: Href;
  readonly testid: string;
};

export type DiagnosticsSectionProps = {
  /** Whether the performance monitor is on, shown on its row. */
  readonly perfEnabled: boolean;
  /** Open a diagnostics screen. */
  readonly onNavigate: (href: Href) => void;
};

function useTroubleshootingRows(
  props: DiagnosticsSectionProps
): Accessor<readonly TroubleshootingRow[]> {
  const { t } = useLingui();
  return () => [
    {
      title: t`Sync`,
      caption: t`Changes waiting to send`,
      icon: RefreshCwIcon,
      href: '/more/sync',
      testid: 'settings-sync',
    },
    {
      title: t`Client config`,
      caption: t`Settings from the server`,
      icon: SlidersHorizontalIcon,
      href: '/more/client-config',
      testid: 'settings-client-config',
    },
    {
      title: t`Performance`,
      caption: t`Frame rate and responsiveness`,
      value: props.perfEnabled ? t`On` : t`Off`,
      icon: GaugeIcon,
      href: '/more/performance',
      testid: 'settings-performance',
    },
  ];
}

export function DiagnosticsSection(
  props: DiagnosticsSectionProps
): JSX.Element {
  const rows = useTroubleshootingRows(props);
  return (
    <MenuSection title={<Trans>Diagnostics</Trans>}>
      <For each={rows()}>
        {(row) => (
          <MenuRow
            title={row.title}
            caption={row.caption}
            value={row.value}
            leading={<row.icon size={ROW_ICON_SIZE} color="icon" />}
            href={row.href}
            onClick={() => props.onNavigate(row.href)}
            dataSet={{ testid: row.testid }}
          />
        )}
      </For>
    </MenuSection>
  );
}
