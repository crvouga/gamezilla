import { GameSetupMode } from '@libs/spaces-client-ts/game-setup-mode';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { GameActionButton } from '@pkgs/ui-root-client-ts/game-action-button';
import {
  GameLobbyDock,
  GameModeCard,
} from '@pkgs/ui-root-client-ts/game-lobby';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { FrameLobbyPage } from './game-frame-shell';
import type { FramePlaceProps } from './game-session-screen-view';

/** Opening the table, at the foot of the screen where its set-up keeps Start. */
function EntryDock(props: FramePlaceProps): JSX.Element {
  return (
    <GameLobbyDock
      status={
        <P variant="bodyBold" role="status" testId="play-friend-entry-line">
          <Trans>Open a table, then people in this space take its seats.</Trans>
        </P>
      }
    >
      <GameActionButton
        variant="solid"
        size="lg"
        title={<Trans>Open table</Trans>}
        operation={() =>
          props.onChoose({ operation: 'create', mode: props.mode })
        }
        dataSet={{ testid: 'game-session-create' }}
      />
    </GameLobbyDock>
  );
}

/**
 * Play a Friend before any game, laid out as Play Bots is: what the game
 * is, what opening a table does, and Open table as the one command. Opening
 * this screen creates nothing. Someone who may not open a table is told the
 * host does.
 */
export function PlaySetupEntry(props: FramePlaceProps): JSX.Element {
  return (
    <FrameLobbyPage
      {...props}
      screenId={props.mode}
      dock={
        <Show when={props.canCreate}>
          <EntryDock {...props} />
        </Show>
      }
    >
      <GameSetupMode />
      <GameModeCard
        eyebrow={
          <>
            <Trans>Play a Friend</Trans>
            {'\u00a0· '}
            <Text variant="inherit" testId="play-friend-unrated">
              <Trans>Unrated</Trans>
            </Text>
          </>
        }
        title={props.title}
        summary={props.goal}
        dataSet={{ testid: 'play-friend-mode' }}
      />
      <Show when={!props.canCreate}>
        <Notice>
          <Trans>Waiting for the host to start a game.</Trans>
        </Notice>
      </Show>
    </FrameLobbyPage>
  );
}
