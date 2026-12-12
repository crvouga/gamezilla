import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { SyncEngineStatus } from '@pkgs/sync-engine-client-ts/sync-status';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { RefreshCwIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuScreen } from '@pkgs/ui-root-client-ts/menu-screen';
import {
  MenuSection,
  MenuSectionContent,
} from '@pkgs/ui-root-client-ts/menu-section';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import type { StatusDotStatus } from '@pkgs/ui-root-client-ts/status-dot';
import { StatusDot } from '@pkgs/ui-root-client-ts/status-dot';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { type Accessor, Show } from 'solid-js';
import { ConnectionValue } from './connection-value';

const STATUS_DOT_SIZE = 'lg';
const BUTTON_ICON_SIZE = 'sm';

export function connectionDotStatus(
  connection: SyncEngineStatus['connection'],
  hasError: boolean
): StatusDotStatus {
  if (hasError) return 'warning';
  if (connection === 'connected') return 'online';
  if (connection === 'disconnected') return 'offline';
  return 'pending';
}

function lastErrorOf(status: SyncEngineStatus): string | null {
  return status.lastError !== null && status.lastError.length > 0
    ? status.lastError
    : null;
}

function useConnectionLabel(
  status: Accessor<SyncEngineStatus>
): Accessor<string> {
  const { t } = useLingui();
  return () => {
    const c = status().connection;
    if (c === 'disconnected') return t`Disconnected`;
    if (c === 'connecting') return t`Connecting`;
    if (c === 'syncing') return t`Syncing`;
    return t`Connected`;
  };
}

function StateSection(props: {
  readonly status: SyncEngineStatus;
}): JSX.Element {
  const { t } = useLingui();
  const yesNo = (v: boolean): string => (v ? t`Yes` : t`No`);
  const lastError = (): string | null => lastErrorOf(props.status);
  return (
    <MenuSection title={<Trans>State</Trans>}>
      <MenuRow
        title={t`Online`}
        trailing={<ConnectionValue value={yesNo(props.status.online)} />}
        dataSet={{ testid: 'sync-online' }}
      />
      <MenuRow
        title={t`Has synced`}
        trailing={<ConnectionValue value={yesNo(props.status.hasSynced)} />}
        dataSet={{ testid: 'sync-has-synced' }}
      />
      <MenuRow
        title={t`Has ever synced`}
        trailing={<ConnectionValue value={yesNo(props.status.hasEverSynced)} />}
      />
      <MenuRow
        title={t`Last error`}
        trailing={
          <ConnectionValue
            value={lastError() === null ? t`None` : t`See below`}
          />
        }
      />
    </MenuSection>
  );
}

function LastErrorNotice(props: {
  readonly status: SyncEngineStatus;
}): JSX.Element {
  return (
    <Show when={lastErrorOf(props.status)}>
      {(err) => (
        <MenuSectionContent>
          <Notice tone="error" dataSet={{ testid: 'sync-last-error' }}>
            <P variant="inherit" tone="inherit" selectable>
              {err()}
            </P>
          </Notice>
        </MenuSectionContent>
      )}
    </Show>
  );
}

export type SyncScreenViewProps = {
  readonly status: SyncEngineStatus;
  readonly refusedChanges?: JSX.Element;
  readonly onRetry: () => void;
};

/** Presentational Sync diagnostics screen displaying sync engine state, refused changes, and a retry action. */
export function SyncScreenView(props: SyncScreenViewProps): JSX.Element {
  const { t } = useLingui();
  const connectionLabel = useConnectionLabel(() => props.status);

  return (
    <MenuScreen
      screenId="sync"
      breadcrumbs={[
        { name: <Trans>Profile</Trans>, href: '/profile' },
        { name: <Trans>Settings</Trans>, href: '/more' },
        {
          name: <Trans>Connection status</Trans>,
          href: '/more/troubleshooting',
        },
        { name: <Trans>Sync</Trans> },
      ]}
    >
      <MenuSection title={<Trans>Connection</Trans>}>
        <MenuRow
          title={t`Status`}
          trailing={
            <ConnectionValue
              value={connectionLabel()}
              trailing={
                <StatusDot
                  status={connectionDotStatus(
                    props.status.connection,
                    lastErrorOf(props.status) !== null
                  )}
                  size={STATUS_DOT_SIZE}
                />
              }
            />
          }
        />
      </MenuSection>
      <StateSection status={props.status} />
      <LastErrorNotice status={props.status} />
      {props.refusedChanges}
      <MenuSectionContent>
        <Button
          title={t`Retry sync`}
          intent="neutral"
          variant="outline"
          startIcon={<RefreshCwIcon size={BUTTON_ICON_SIZE} />}
          onClick={() => props.onRetry()}
          dataSet={{ testid: 'sync-retry' }}
        />
      </MenuSectionContent>
    </MenuScreen>
  );
}
