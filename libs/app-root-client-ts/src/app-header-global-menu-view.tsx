/** @jsxImportSource @solidjs/web */

import type { GlobalMenuIdentity } from '@libs/app-env-client-ts/global-menu-identity-context';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import {
  SettingsIcon,
  UserIcon,
  Volume2Icon,
  VolumeXIcon,
} from '@pkgs/ui-root-client-ts/icons';
import type {
  OverflowMenuAction,
  OverflowMenuHeader,
} from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { OverflowMenuButton } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import type { StatusDotStatus } from '@pkgs/ui-root-client-ts/status-dot';
import { StatusDot } from '@pkgs/ui-root-client-ts/status-dot';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo } from 'solid-js';

const CONNECTIVITY_DOT_SIZE = 14;
const TRIGGER_AVATAR_SIZE = 32;
const HEADER_AVATAR_SIZE = 40;

import { useConnectivityStatusLabel } from './connection-copy';

export type AppHeaderGlobalMenuViewProps = {
  /** Who is signed in on this device, as the identity publisher shows it. */
  readonly identity: GlobalMenuIdentity;
  /** The connection in one dot: online, offline, syncing or a sync issue. */
  readonly connectivity: StatusDotStatus;
  readonly muted: boolean;
  readonly onMutedChange: (muted: boolean) => void;
  /** Open the row's screen. */
  readonly onNavigate: (href: string) => void;
};

/**
 * The Connectivity row: its label, then the status in words beside a status
 * dot. It is named by what it shows ("Connectivity Online"), so a listener
 * hears the visible label (WCAG 2.5.3).
 */
export function connectivityMenuAction(row: {
  readonly label: string;
  readonly status: StatusDotStatus;
  readonly statusLabel: string;
  readonly onClick: () => void;
}): OverflowMenuAction {
  return {
    id: 'connectivity',
    label: row.label,
    subtitle: row.statusLabel,
    leading: <StatusDot status={row.status} size={CONNECTIVITY_DOT_SIZE} />,
    onClick: row.onClick,
  };
}

function useGlobalMenuActions(
  props: AppHeaderGlobalMenuViewProps
): Accessor<readonly OverflowMenuAction[]> {
  const { t } = useLingui();
  const connectivityStatusLabel = useConnectivityStatusLabel();
  const go = (href: string) => () => props.onNavigate(href);
  return createMemo(() => [
    {
      id: 'account',
      label: t`Account`,
      icon: UserIcon,
      onClick: go('/more/account'),
      dataSet: { testid: Handles.globalMenuAccount },
    },
    {
      id: 'settings',
      label: t`Settings`,
      icon: SettingsIcon,
      onClick: go('/more'),
      endsGroup: true,
      dataSet: { testid: Handles.globalMenuSettings },
    },
    {
      id: 'sound',
      label: props.muted ? t`Unmute sound effects` : t`Mute sound effects`,
      icon: props.muted ? VolumeXIcon : Volume2Icon,
      onClick: () => props.onMutedChange(!props.muted),
      dataSet: { testid: Handles.globalMenuSound },
    },
    connectivityMenuAction({
      label: t`Connection status`,
      status: props.connectivity,
      statusLabel: connectivityStatusLabel(props.connectivity),
      onClick: go('/more/troubleshooting'),
    }),
  ]);
}

/** Shell default face when no sub published one: your own placeholder. */
function DefaultAccountFace(props: { readonly size: number }): JSX.Element {
  return <Avatar size={props.size} you />;
}

function accountFace(identity: GlobalMenuIdentity, size: number): JSX.Element {
  const render = identity.avatar;
  if (render === null) return <DefaultAccountFace size={size} />;
  return render(size);
}

function useGlobalMenuHeader(
  props: AppHeaderGlobalMenuViewProps
): Accessor<OverflowMenuHeader> {
  const { t } = useLingui();
  return createMemo(() => {
    const current = props.identity;
    const { usernameLabel, email } = current;
    const avatar = accountFace(current, HEADER_AVATAR_SIZE);
    if (usernameLabel !== null && usernameLabel.length > 0) {
      return {
        title: usernameLabel,
        subtitle: email ?? undefined,
        avatar,
      };
    }
    if (email !== null && email.length > 0) {
      return { title: email, avatar };
    }
    return { title: t`Account`, avatar };
  });
}

/** The account face opens account navigation and device controls. */
export function AppHeaderGlobalMenuView(
  props: AppHeaderGlobalMenuViewProps
): JSX.Element {
  const { t } = useLingui();
  const actions = useGlobalMenuActions(props);
  const header = useGlobalMenuHeader(props);
  const face = createMemo(() =>
    accountFace(props.identity, TRIGGER_AVATAR_SIZE)
  );
  // The app bar's account opens downward, from its right edge.
  return (
    <OverflowMenuButton
      placement="bottom-end"
      tooltipPlacement="bottom-end"
      actions={actions()}
      header={header()}
      trigger={face()}
      aria-label={t`Account menu`}
      dataSet={{ testid: Handles.statusCurrentUser }}
    />
  );
}
