// @io-wall-ok locale
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useLingui as useLinguiRuntime } from '@pkgs/lingui-solid-client-ts/runtime';
import { RefreshCwIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuScreen } from '@pkgs/ui-root-client-ts/menu-screen';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import type { StatusDotStatus } from '@pkgs/ui-root-client-ts/status-dot';
import { StatusDot } from '@pkgs/ui-root-client-ts/status-dot';
import type { JSX } from '@solidjs/web';
import { type ConnectionCause, connectionStateOf } from './connection-cause';
import {
  useConnectionExplanation,
  useConnectionStatusLabel,
} from './connection-copy';
import {
  DiagnosticsSection,
  type DiagnosticsSectionProps,
} from './diagnostics-section';

const STATUS_DOT_SIZE = 12;
const BUTTON_ICON_SIZE = 16;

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
      : new Intl.DateTimeFormat(i18n().locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(atMs));
}

export type ConnectionScreenViewProps = DiagnosticsSectionProps & {
  /** Why the app is, or is not, connected right now. */
  readonly cause: ConnectionCause;
  /** When the server last answered (epoch ms), or `null` if it never has. */
  readonly lastSyncedAtMs: number | null;
  /** Probe the product again; disabled while working offline. */
  readonly onCheckAgain: () => void;
};

/**
 * The connection screen, presentational: whether the app can reach the product,
 * the work-offline switch, and a way to check again.
 */
export function ConnectionScreenView(
  props: ConnectionScreenViewProps
): JSX.Element {
  const { t } = useLingui();
  const statusLabel = useConnectionStatusLabel();
  const explanation = useConnectionExplanation();
  const lastConnected = useLastConnectedLabel();
  return (
    <MenuScreen
      screenId="connection"
      breadcrumbs={[
        { name: <Trans>Profile</Trans>, href: '/profile' },
        { name: <Trans>Settings</Trans>, href: '/more' },
        { name: <Trans>Connection status</Trans> },
      ]}
    >
      <MenuSection title={t`Connection`} footer={explanation(props.cause)}>
        <MenuRow
          title={t`Status`}
          value={statusLabel(props.cause)}
          trailing={
            <StatusDot status={dotOf(props.cause)} size={STATUS_DOT_SIZE} />
          }
          hideChevron
          dataSet={{
            testid: Handles.connectionState(connectionStateOf(props.cause)),
          }}
        />
        <MenuRow
          title={t`Last connected`}
          value={lastConnected(props.lastSyncedAtMs)}
          hideChevron
        />
        <MenuRow
          title={t`Check again`}
          leading={<RefreshCwIcon size={BUTTON_ICON_SIZE} color="icon" />}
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
      <DiagnosticsSection
        perfEnabled={props.perfEnabled}
        onNavigate={props.onNavigate}
      />
    </MenuScreen>
  );
}
