import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { MenuScreen } from '@pkgs/ui-root-client-ts/menu-screen';
import type { JSX } from '@solidjs/web';

type Leaf = { readonly screenId: string; readonly name: JSX.Element };

function AccountRouteLoading(props: { readonly leaf?: Leaf }): JSX.Element {
  const trail = () => {
    const root = [
      { name: <Trans>Profile</Trans>, href: '/profile' as const },
      { name: <Trans>Settings</Trans>, href: '/more' as const },
    ];
    const leaf = props.leaf;
    return leaf === undefined
      ? [...root, { name: <Trans>Account</Trans> }]
      : [
          ...root,
          { name: <Trans>Account</Trans>, href: '/more/account' as const },
          { name: leaf.name },
        ];
  };
  return (
    <MenuScreen
      screenId={props.leaf?.screenId ?? 'account'}
      breadcrumbs={trail()}
    >
      <LoadingState variant="compact" />
    </MenuScreen>
  );
}

/**
 * What an account screen shows while its code is still arriving: the header
 * and breadcrumb trail the loaded screen has, so a slow or stalled download
 * never strands the person without a way back. Without it the wait is the
 * full-screen boot loader, which carries no navigation.
 */
export function AccountLoading(): JSX.Element {
  return <AccountRouteLoading />;
}

export function AccountDevicesLoading(): JSX.Element {
  return (
    <AccountRouteLoading
      leaf={{ screenId: 'account-devices', name: <Trans>Devices</Trans> }}
    />
  );
}

export function AccountDeviceLoading(): JSX.Element {
  return (
    <AccountRouteLoading
      leaf={{ screenId: 'account-device-detail', name: <Trans>Device</Trans> }}
    />
  );
}

export function AccountProvidersLoading(): JSX.Element {
  return (
    <AccountRouteLoading
      leaf={{
        screenId: 'account-providers',
        name: <Trans>Sign-in providers</Trans>,
      }}
    />
  );
}
