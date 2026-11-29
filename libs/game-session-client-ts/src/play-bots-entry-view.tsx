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

/**
 * Starting against bots, at the foot of the screen where the set-up keeps
 * its Start. Start game is the one filled command; the set-up, with the
 * bots, the clock and the rules, is the quiet one beside it. A game whose
 * player arranges a private setup has that to do first, so its set-up is
 * the one command.
 */
function EntryDock(props: FramePlaceProps): JSX.Element {
  const setUp = () => props.onChoose({ operation: 'create', mode: 'vs-bot' });
  return (
    <GameLobbyDock
      status={
        <P variant="bodyBold" role="status" testId="play-bots-entry-line">
          <Trans>You play, and bots take every other seat.</Trans>
        </P>
      }
    >
      <Show
        when={props.quickStart}
        fallback={
          <GameActionButton
            title={<Trans>Set up bot game</Trans>}
            variant="solid"
            size="lg"
            operation={setUp}
            dataSet={{ testid: 'game-session-create' }}
          />
        }
      >
        <GameActionButton
          title={<Trans>Start game</Trans>}
          variant="solid"
          size="lg"
          operation={() => props.onStartBots()}
          dataSet={{ testid: 'game-session-start' }}
        />
        <GameActionButton
          title={<Trans>Change options</Trans>}
          size="lg"
          operation={setUp}
          dataSet={{ testid: 'game-session-create' }}
        />
      </Show>
    </GameLobbyDock>
  );
}

/**
 * Play Bots before any game, and for a new game once one is over. Opening
 * it creates nothing, so leaving it leaves nothing behind: Start game
 * creates the game with a bot in every other seat, makes its creator ready
 * and starts it, in one press. Someone who may not start a game is told
 * the host does.
 */
export function PlayBotsEntryPlace(props: FramePlaceProps): JSX.Element {
  return (
    <FrameLobbyPage
      {...props}
      screenId="vs-bot"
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
            <Trans>Play Bots</Trans>
            {'\u00a0· '}
            <Text variant="inherit" testId="play-bots-unrated">
              <Trans>Unrated</Trans>
            </Text>
          </>
        }
        title={props.title}
        summary={props.goal}
        dataSet={{ testid: 'play-bots-mode' }}
      />
      <Show when={!props.canCreate}>
        <Notice>
          <Trans>Waiting for the host to start a game.</Trans>
        </Notice>
      </Show>
    </FrameLobbyPage>
  );
}
