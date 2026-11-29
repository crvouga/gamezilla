import {
  type GameSession,
  gameSessionTerminal,
} from '@libs/game-session-shared-ts/game-session-state';
import {
  DefineSpaceTitle,
  useGameChoicesName,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { type Accessor, createSignal, Show } from 'solid-js';

/** Why a game of another game than the one opened is on screen, said once. */
function OtherGameNotice(props: {
  /** The game on screen. */
  readonly game: string;
  /** It is played already; else it is still set up. */
  readonly active: boolean;
  readonly onRead: () => void;
}): JSX.Element {
  const opened = useGameChoicesName();
  return (
    <Notice tone="info" onDismiss={props.onRead}>
      <P variant="inherit" role="status" testId="game-session-other-game">
        <Show
          when={props.active}
          fallback={
            <Trans>
              A game of {props.game} is still being set up in this space.
            </Trans>
          }
        >
          <Trans>
            A game of {props.game} is still under way in this space.
          </Trans>
        </Show>{' '}
        <Show
          when={opened()}
          fallback={
            <Trans>
              It has to be finished or cancelled before another game can start.
            </Trans>
          }
        >
          {(wanted) => (
            <Trans>
              It has to be finished or cancelled before a game of {wanted()} can
              start.
            </Trans>
          )}
        </Show>
      </P>
    </Notice>
  );
}

/**
 * A game session of another game than the one opened here. The room keeps
 * one game session, so an unfinished one is shown wherever the host takes
 * the space next: the space's bar then names the game on screen, as the
 * table, the board and the result do, and while it is unfinished the screen
 * says why it is there and what lets the opened game start. `name` is the
 * shown game's own name.
 */
export function useOtherGame(
  model: {
    readonly current: Accessor<GameSession | null>;
    readonly otherGame: Accessor<boolean>;
  },
  name: Accessor<string | undefined>
) {
  // The game session the person put the notice away for.
  const [read, setRead] = createSignal<string | null>(null);
  const game = () => (model.otherGame() ? name() : undefined);
  const unread = () => {
    const session = model.current();
    return session === null ||
      gameSessionTerminal(session) ||
      session.id === read()
      ? null
      : session;
  };
  return {
    /** Names the game on screen in the space's bar; nothing for the opened game's own. */
    title: (): JSX.Element => (
      <Show when={game()} keyed>
        {(shown) => <DefineSpaceTitle title={shown} />}
      </Show>
    ),
    /** The reason, on the lobby and in the game menu, until it is put away. */
    notice: (): JSX.Element => (
      <Show when={game()} keyed>
        {(shown) => (
          <Show when={unread()}>
            {(session) => (
              <OtherGameNotice
                game={shown}
                active={session().status === 'active'}
                onRead={() => setRead(session().id)}
              />
            )}
          </Show>
        )}
      </Show>
    ),
  };
}
