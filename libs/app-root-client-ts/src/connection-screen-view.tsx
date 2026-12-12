import { Handles } from '@libs/test-ids-shared-ts/handles';
import { dateTimeFormat } from '@pkgs/intl-format-client-ts/intl-format';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useLingui as useLinguiRuntime } from '@pkgs/lingui-solid-client-ts/runtime';
import { RefreshCwIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuScreen } from '@pkgs/ui-root-client-ts/menu-screen';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import type { StatusDotStatus } from '@pkgs/ui-root-client-ts/status-dot';
import { StatusDot } from '@pkgs/ui-root-client-ts/status-dot';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { type ConnectionCause, connectionStateOf } from './connection-cause';
import {
  useConnectionExplanation,
  useConnectionStatusLabel,
} from './connection-copy';
import { ConnectionValue } from './connection-value';
import {
  DiagnosticsSection,
  type DiagnosticsSectionProps,
} from './diagnostics-section';

const CONNECTION_CAUSES: readonly ConnectionCause[] = [
  'checking',
  'connected',
  'workingOffline',
  'deviceOffline',
  'unreachable',
];

function ConnectionExplanation(props: {
  readonly cause: ConnectionCause;
}): JSX.Element {
  const explanation = useConnectionExplanation();
  return (
    <Text variant="inherit" dataSet={{ 'connection-explanations': '' }}>
      <For each={CONNECTION_CAUSES}>
        {(cause) => (
          <Text variant="inherit" aria-hidden={props.cause !== cause}>
            {explanation(cause)}
          </Text>
        )}
      </For>
    </Text>
  );
}

const STATUS_DOT_SIZE = 'lg';
const BUTTON_ICON_SIZE = 'sm';

function dotOf(cause: ConnectionCause): StatusDotStatus {
  if (cause === 'connected') return 'online';
  if (cause === 'checking') return 'pending';
  if (cause === 'unreachable') return 'warning';
  return 'offline';
}

function useLastConnectedLabel(): (atMs: number | null) => string {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  return (atMs) =>
    atMs === null
      ? t`Not yet`
      : dateTimeFormat(i18n().locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(atMs));
}

export type ConnectionScreenViewProps = DiagnosticsSectionProps & {
  readonly cause: ConnectionCause;
  readonly lastSyncedAtMs: number | null;
  readonly onCheckAgain: () => void;
};

function ConnectionSection(props: ConnectionScreenViewProps): JSX.Element {
  const { t } = useLingui();
  const statusLabel = useConnectionStatusLabel();
  const lastConnected = useLastConnectedLabel();
  return (
    <MenuSection
      title={t`Connection`}
      footer={<ConnectionExplanation cause={props.cause} />}
    >
      <MenuRow
        title={t`Status`}
        trailing={
          <ConnectionValue
            value={statusLabel(props.cause)}
            trailing={
              <StatusDot status={dotOf(props.cause)} size={STATUS_DOT_SIZE} />
            }
          />
        }
        hideChevron
        dataSet={{
          testid: Handles.connectionState(connectionStateOf(props.cause)),
        }}
      />
      <MenuRow
        title={t`Last connected`}
        trailing={
          <ConnectionValue value={lastConnected(props.lastSyncedAtMs)} />
        }
        hideChevron
      />
      <MenuRow
        title={t`Check again`}
        leading={<RefreshCwIcon size={BUTTON_ICON_SIZE} />}
        iconTone="success"
        disabled={props.cause === 'workingOffline'}
        onClick={props.onCheckAgain}
        hideChevron
        dataSet={{ testid: 'connection-check-again' }}
      />
      <MenuRow
        title={t`What works offline`}
        caption={t`Your spaces, solo games and preferences keep working on this device. Changes sync when you reconnect. Signing in, finding people and playing with others need a connection.`}
        dataSet={{ testid: Handles.connectionWithoutConnection }}
      />
    </MenuSection>
  );
}

/** Presentational Settings screen showing connection status, offline capabilities, and diagnostics links. */
export function ConnectionScreenView(
  props: ConnectionScreenViewProps
): JSX.Element {
  return (
    <MenuScreen
      screenId="connection"
      breadcrumbs={[
        { name: <Trans>Profile</Trans>, href: '/profile' },
        { name: <Trans>Settings</Trans>, href: '/more' },
        { name: <Trans>Connection status</Trans> },
      ]}
    >
      <ConnectionSection {...props} />
      <DiagnosticsSection
        perfEnabled={props.perfEnabled}
        onNavigate={props.onNavigate}
      />
    </MenuScreen>
  );
}
