import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { CollectionScreen } from '@pkgs/ui-root-client-ts/collection-screen';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import type { JSX } from '@solidjs/web';

type AccountRouteLoadingProps = {
  readonly screenId: string;
  readonly leafName?: JSX.Element;
};

function AccountRouteLoading(props: AccountRouteLoadingProps): JSX.Element {
  const trail = () => {
    const root = [
      { name: <Trans>Profile</Trans>, href: '/profile' as const },
      { name: <Trans>Settings</Trans>, href: '/more' as const },
    ];
    const leafName = props.leafName;
    return leafName === undefined
      ? [...root, { name: <Trans>Account</Trans> }]
      : [
          ...root,
          { name: <Trans>Account</Trans>, href: '/more/account' as const },
          { name: leafName },
        ];
  };
  return (
    <CollectionScreen screenId={props.screenId} breadcrumbs={trail()}>
      <LoadingState />
    </CollectionScreen>
  );
}

/**
 * What an account screen shows while its code is still arriving: the header
 * and breadcrumb trail the loaded screen has, so a slow or stalled download
 * never strands the person without a way back. Without it the wait is the
 * full-screen boot loader, which carries no navigation.
 */
export function AccountLoading(): JSX.Element {
  return <AccountRouteLoading screenId="account" />;
}

export function AccountDevicesLoading(): JSX.Element {
  return (
    <AccountRouteLoading
      screenId="account-devices"
      leafName={<Trans>Devices</Trans>}
    />
  );
}

export function AccountDeviceLoading(): JSX.Element {
  return (
    <AccountRouteLoading
      screenId="account-device-detail"
      leafName={<Trans>Device</Trans>}
    />
  );
}

export function AccountProvidersLoading(): JSX.Element {
  return (
    <AccountRouteLoading
      screenId="account-providers"
      leafName={<Trans>Sign-in providers</Trans>}
    />
  );
}
