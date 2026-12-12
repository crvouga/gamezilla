import { GameScreen } from '@pkgs/game-ui-client-ts/game-screen';
import {
  FixedGameSession,
  type GameSessionAllMoves,
} from '@pkgs/game-ui-client-ts/game-session-layout';
import { GameWatcherCount } from '@pkgs/game-ui-client-ts/game-watching';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { FrameMovesCard } from './game-frame-moves-view';
import { FrameStage } from './game-frame-stage';
import { FrameFactsView, frameWatchersLabel } from './game-frame-status-view';
import type {
  FramePlaceProps,
  FramePlayProps,
} from './game-session-screen-view';
import { SessionCoach } from './session-coach';
import { createRailCommands } from './use-rail-commands';

/** The title-row facts and exact watcher count. */
export function FrameFacts(
  props: Pick<FramePlaceProps, 'status' | 'watchers'>
): JSX.Element {
  return (
    <>
      <FrameFactsView status={props.status} />
      <Show when={props.watchers > 0}>
        <GameWatcherCount
          value={props.watchers}
          label={frameWatchersLabel(props.watchers)}
          dataSet={{ testid: 'game-session-watchers' }}
        />
      </Show>
    </>
  );
}

function allMovesOf(props: FramePlayProps): GameSessionAllMoves | undefined {
  const record = props.record;
  if (record === null || !record.turns || record.moves.length === 0)
    return undefined;
  return {
    label: <Trans>All moves</Trans>,
    testId:
      props.mode === 'vs-human'
        ? 'game-session-all-moves'
        : 'play-bots-all-moves',
    onPress: () => {
      props.onSeek(record.displayedPly);
      props.onOpenMoves();
    },
  };
}

function ReadOnlyTurn(props: FramePlaceProps): JSX.Element {
  const deciding = () =>
    [props.table.near, ...props.table.others].filter((seat) => seat?.deciding);
  const name = () =>
    deciding().length === 1 ? deciding()[0]?.plainName : null;
  return (
    <Show when={name()}>
      {(player) => (
        <P variant="caption" align="center">
          <Trans>{player()} to move.</Trans>
        </P>
      )}
    </Show>
  );
}

export function GameSessionBoardLayout(
  props: FramePlayProps & {
    readonly facts: JSX.Element;
    readonly statusLine: JSX.Element;
    readonly statusSpokenOnly?: boolean | undefined;
    readonly primaryAction?: JSX.Element;
    readonly actions: JSX.Element;
  }
): JSX.Element {
  const session = useSpaceSessionStatus();
  const active = () => !session?.readOnly;
  const rail = createRailCommands();
  return (
    <GameScreen
      screenId={props.mode + '-play'}
      title={props.title}
      compactInset={props.table.compactInset}
      facts={props.facts}
    >
      <FixedGameSession
        dataSet={{
          component:
            props.mode === 'vs-human'
              ? 'GameSessionContent'
              : 'PlayBotsContent',
          testid: 'game-session-content',
          ...(rail.inline() ? {} : { 'bottom-actions': '' }),
          'can-flip': String(!!props.canFlip),
          phase: props.phase,
        }}
        status={
          <Show
            when={active()}
            fallback={
              <Show when={!session?.paused}>
                <ReadOnlyTurn {...props} />
              </Show>
            }
          >
            {props.statusLine}
          </Show>
        }
        statusSpokenOnly={props.statusSpokenOnly}
        coach={
          <Show when={props.phase === 'active' && !session?.paused}>
            <SessionCoach {...props} />
          </Show>
        }
        primaryAction={<Show when={active()}>{props.primaryAction}</Show>}
        actions={<Show when={active()}>{props.actions}</Show>}
        history={<FrameMovesCard {...props} />}
        allMoves={active() ? allMovesOf(props) : undefined}
      >
        {(information) => (
          <FrameStage {...props} view="stage" information={information} />
        )}
      </FixedGameSession>
    </GameScreen>
  );
}
