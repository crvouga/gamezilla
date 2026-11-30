import {
  ADMINISTRATION_PATH,
  OBSERVATORY_PATH,
  SYNTHETIC_USERS_PATH,
  syntheticUserPath,
} from '@libs/observatory-shared-ts/observatory-routes';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { RefreshCwIcon } from '@pkgs/ui-root-client-ts/icons';
import type {
  ScreenBaseAction,
  ScreenBaseBreadcrumb,
} from '@pkgs/ui-root-client-ts/screen-base-types';

export function panelCrumbs(
  tail: readonly ScreenBaseBreadcrumb[]
): ScreenBaseBreadcrumb[] {
  return [
    { name: <Trans>Administration</Trans>, href: ADMINISTRATION_PATH },
    { name: <Trans>User Observatory</Trans>, href: OBSERVATORY_PATH },
    ...(tail.length === 0
      ? [{ name: <Trans>Synthetic Population</Trans> }]
      : [
          {
            name: <Trans>Synthetic Population</Trans>,
            href: SYNTHETIC_USERS_PATH,
          },
          ...tail,
        ]),
  ];
}

export function syntheticUserCrumbs(
  user: { readonly id: string; readonly username: string } | undefined,
  current: ScreenBaseBreadcrumb
): ScreenBaseBreadcrumb[] {
  return panelCrumbs([
    user === undefined
      ? { name: <Trans>Synthetic User</Trans>, href: SYNTHETIC_USERS_PATH }
      : { name: user.username, href: syntheticUserPath(user.id) },
    current,
  ]);
}

export function useRefreshAction(props: {
  readonly loading: boolean;
  readonly onRefresh: () => void;
}): () => ScreenBaseAction[] {
  const { t } = useLingui();
  return () => [
    {
      type: 'secondary',
      label: t`Refresh`,
      icon: RefreshCwIcon,
      loading: props.loading,
      onClick: () => props.onRefresh(),
    },
  ];
}
