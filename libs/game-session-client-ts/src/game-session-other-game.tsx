import {
  type GameSession,
  gameSessionTerminal,
  type PlayMode,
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

function OtherGameNotice(props: {
  readonly game: string;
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

function ElsewhereNotice(props: {
  readonly mode: PlayMode;
  readonly onRead: () => void;
}): JSX.Element {
  return (
    <Notice tone="info" onDismiss={props.onRead}>
      <P variant="inherit" role="status" testId="game-session-elsewhere">
        <Show
          when={props.mode === 'vs-human'}
          fallback={
            <Trans>
              A bot game is still being set up in this space. It has to be
              finished or cancelled before a table for friends can open.
            </Trans>
          }
        >
          <Trans>
            A table for playing a friend is still being set up in this space. It
            has to be finished or cancelled before a bot game can start.
          </Trans>
        </Show>
      </P>
    </Notice>
  );
}

export function useOtherGame(
  model: {
    readonly current: Accessor<GameSession | null>;
    readonly otherGame: Accessor<boolean>;
    readonly elsewhere: Accessor<GameSession | null>;
  },
  name: Accessor<string | undefined>
) {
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
  const unreadElsewhere = () => {
    const session = model.elsewhere();
    return session === null || session.id === read() ? null : session;
  };
  return {
    title: (): JSX.Element => (
      <Show when={game()} keyed>
        {(shown) => <DefineSpaceTitle title={shown} />}
      </Show>
    ),
    notice: (): JSX.Element => (
      <>
        <Show when={unreadElsewhere()}>
          {(session) => (
            <ElsewhereNotice
              mode={session().mode}
              onRead={() => setRead(session().id)}
            />
          )}
        </Show>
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
      </>
    ),
  };
}
