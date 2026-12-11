import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { MenuList } from '@pkgs/ui-root-client-ts/menu-list';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import type { JSX } from '@solidjs/web';

export function NoFriendRequests(): JSX.Element {
  return (
    <MenuList>
      <MenuRow
        title={<Trans>Friend requests</Trans>}
        value={<Trans>None</Trans>}
      />
    </MenuList>
  );
}
