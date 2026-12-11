import { useGameMotif } from '@pkgs/game-ui-client-ts/game-motif';
import { GameTile } from '@pkgs/game-ui-client-ts/game-tile';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { GaugeIcon, PauseIcon, UsersIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import {
  MultiplayerMenuPlace,
  type MultiplayerPlaceFrame,
} from './multiplayer-place-frame';

function GuideHead(): JSX.Element {
  return (
    <Show when={useGameMotif()()}>
      {(motif) => (
        <StackVertical align="center">
          <GameTile motif={motif()} size="hero" />
        </StackVertical>
      )}
    </Show>
  );
}

/**
 * What a search does, in three short points, each a title over one plain
 * line. Nothing here is pressed: it is read, then Back.
 */
export function MultiplayerGuideView(
  props: MultiplayerPlaceFrame
): JSX.Element {
  return (
    <MultiplayerMenuPlace {...props} title={<Trans>How it works</Trans>}>
      <GuideHead />
      <MenuSection dataSet={{ testid: 'multiplayer-guide' }}>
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
    </MultiplayerMenuPlace>
  );
}
