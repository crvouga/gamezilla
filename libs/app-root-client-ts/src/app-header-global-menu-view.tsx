import type { GlobalMenuIdentity } from '@libs/app-env-client-ts/global-menu-identity-context';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { AvatarSizeName } from '@pkgs/ui-root-client-ts/avatar';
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
import { useThemeMenuAction } from '@pkgs/ui-root-client-ts/theme-controls';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo } from 'solid-js';

const CONNECTIVITY_DOT_SIZE = 'lg';
const TRIGGER_AVATAR_SIZE = 'sm';
const HEADER_AVATAR_SIZE = 'md';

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
  const themeAction = useThemeMenuAction();
  const go = (href: string) => () => props.onNavigate(href);
  return createMemo(() => [
    {
      id: 'account',
      label: t`Account`,
      icon: UserIcon,
      cue: 'forward',
      onClick: go('/more/account'),
      dataSet: { testid: Handles.globalMenuAccount },
    },
    {
      id: 'settings',
      label: t`Settings`,
      icon: SettingsIcon,
      cue: 'forward',
      onClick: go('/more'),
      endsGroup: true,
      dataSet: { testid: Handles.globalMenuSettings },
    },
    themeAction(),
    {
      id: 'sound',
      label: props.muted ? t`Unmute sound effects` : t`Mute sound effects`,
      icon: props.muted ? VolumeXIcon : Volume2Icon,
      onClick: () => props.onMutedChange(!props.muted),
      dataSet: { testid: Handles.globalMenuSound },
    },
    {
      ...connectivityMenuAction({
        label: t`Connection status`,
        status: props.connectivity,
        statusLabel: connectivityStatusLabel(props.connectivity),
        onClick: go('/more/troubleshooting'),
      }),
      cue: 'forward',
    },
  ]);
}

function DefaultAccountFace(props: {
  readonly size: AvatarSizeName;
}): JSX.Element {
  return <Avatar size={props.size} you />;
}

function accountFace(
  identity: GlobalMenuIdentity,
  size: AvatarSizeName
): JSX.Element {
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
