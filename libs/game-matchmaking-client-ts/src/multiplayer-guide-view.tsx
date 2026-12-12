import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { GaugeIcon, PauseIcon, UsersIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import type { JSX } from '@solidjs/web';

/** What a search does, in three short points, inline on the setup. */
export function MultiplayerGuideView(): JSX.Element {
  return (
    <MenuSection
      title={<Trans>How it works</Trans>}
      dataSet={{ testid: 'multiplayer-guide' }}
    >
      <MenuRow
        leading={<GaugeIcon size="md" />}
        iconTone="brand"
        title={<Trans>Every match is rated</Trans>}
        caption={<Trans>Win, lose or draw, your rating moves once.</Trans>}
      />
      <MenuRow
        leading={<PauseIcon size="md" />}
        iconTone="warning"
        title={<Trans>Stop whenever you like</Trans>}
        caption={
          <Trans>A search waits until you stop it or are matched.</Trans>
        }
      />
      <MenuRow
        leading={<UsersIcon size="md" />}
        iconTone="success"
        title={<Trans>Only people you can play</Trans>}
        caption={
          <Trans>Never someone you've blocked, or who blocked you.</Trans>
        }
      />
    </MenuSection>
  );
}
