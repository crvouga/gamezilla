import { t } from '@lingui/core/macro';
import { GameBoardStage } from '@pkgs/game-ui-client-ts/game-board-stage';
import { GameMoveSteps } from '@pkgs/game-ui-client-ts/game-move-steps';
import {
  GAME_PLAYER_CHIP_AVATAR_SIZE,
  GamePlayerChip,
  GamePlayerRail,
} from '@pkgs/game-ui-client-ts/game-player-rail';
import { GameScreen } from '@pkgs/game-ui-client-ts/game-screen';
import {
  type GameSeatLook,
  GameSeatSwatch,
} from '@pkgs/game-ui-client-ts/game-seat-swatch';
import { FixedGameSession } from '@pkgs/game-ui-client-ts/game-session-layout';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ArrowLeftIcon } from '@pkgs/ui-root-client-ts/icons';
import { useRelativeTimeLabel } from '@pkgs/ui-root-client-ts/relative-time';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useDocumentShortcuts } from '@pkgs/ui-root-client-ts/use-document-shortcuts';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Match, Show, Switch } from 'solid-js';
import { CoachReviewCommands } from './coach-review-commands';
import { type CoachReview, CoachReviewPanel } from './coach-review-view';
import { FramePersonAvatar } from './game-frame-people';
import { OwnSeatMark } from './game-frame-seat-tags';
import type { FramePeople } from './game-frame-view-types';
import {
  type GameHistoryOutcome,
  type GameHistoryPlayer,
  HistoryPlayers,
} from './game-history-screen-view';
import { ReplayMoveStrip } from './game-replay-move-strip';
import { ReplayPrompt } from './session-coach';

export type GameReplayPlayer = GameHistoryPlayer & {
  readonly sideLabel: string;
  readonly swatch?: GameSeatLook | undefined;
  readonly winner: boolean;
  readonly you: boolean;
};

export type GameReplayMove = {
  readonly label: string;
  readonly sideLabel?: string | undefined;
  readonly swatch?: GameSeatLook | undefined;
};

export type GameReplayScreenViewProps = {
  readonly directBoard?: boolean | undefined;
  readonly onStudy?: (() => void) | undefined;
  /** Everyone who played, in seat order. */
  readonly players: readonly GameReplayPlayer[];
  /** The viewer's result; `null` when they did not play. */
  readonly outcome: GameHistoryOutcome | null;
  /** When it ended, as an ISO instant; `null` when unknown. */
  readonly endedAt: string | null;
  /** The position shown: 0 is the start, `moves.length` the end. */
  readonly ply: number;
  readonly moves: readonly GameReplayMove[];
  /** The word that names bare-number moves once (`Column`); `''` for none. */
  readonly moveHeading: string;
  /** The position shown, for automated observers. */
  readonly position: string;
  /** The game's own board, read-only, at `position`. */
  readonly board: JSX.Element;
  /** The coach's review, for a game that has a coach. */
  readonly review?: CoachReview | null | undefined;
  /** The review opens on the coach's report (the default). */
  readonly reportOpen?: boolean | undefined;
  readonly people?: FramePeople | undefined;
  /** Show the position after `ply` moves. */
  readonly onSeek: (ply: number) => void;
  /** Back to the list of finished games. */
  readonly onBack: () => void;
};

function ShownPosition(props: GameReplayScreenViewProps): JSX.Element {
  const last = () => props.moves.length;
  return (
    <StackVertical
      align="center"
      role="status"
      testId="game-history-review-move"
      dataSet={{ 'shown-position': props.position, ply: String(props.ply) }}
    >
      <P variant="label">
        <Show when={last() > 0} fallback={<Trans>No moves were played</Trans>}>
          <Show when={props.ply > 0} fallback={<Trans>Start</Trans>}>
            <Trans>
              Move {props.ply} of {last()}
            </Trans>
          </Show>
        </Show>
      </P>
      <Show when={last() > 0}>
        <Show
          when={props.ply > 0 && props.ply < last()}
          fallback={
            <P variant="caption" tone="secondary">
              <Show when={props.ply > 0} fallback={<Trans>No moves yet</Trans>}>
                <Show
                  when={props.outcome}
                  fallback={<Trans>Final position</Trans>}
                >
                  {(outcome) => <ReplayOutcome outcome={outcome()} />}
                </Show>
              </Show>
            </P>
          }
        >
          <ShownMove {...props} />
        </Show>
      </Show>
    </StackVertical>
  );
}

function ShownMove(props: GameReplayScreenViewProps): JSX.Element {
  const move = () => props.moves[props.ply - 1];
  return (
    <StackHorizontal align="center" gap="xs">
      <Show when={move()?.swatch}>
        {(look) => (
          <GameSeatSwatch look={look()} label={move()?.sideLabel ?? ''} />
        )}
      </Show>
      <P variant="caption" tone="secondary">
        <Show when={props.moveHeading !== ''}>{props.moveHeading} </Show>
        {move()?.label}
      </P>
    </StackHorizontal>
  );
}

function ReplayOutcome(props: {
  readonly outcome: GameHistoryOutcome;
}): JSX.Element {
  return (
    <Switch>
      <Match when={props.outcome === 'won'}>
        <Trans>You won</Trans>
      </Match>
      <Match when={props.outcome === 'lost'}>
        <Trans>You lost</Trans>
      </Match>
      <Match when={props.outcome === 'draw'}>
        <Trans>A draw</Trans>
      </Match>
      <Match when={props.outcome === 'cancelled'}>
        <Trans>Cancelled</Trans>
      </Match>
    </Switch>
  );
}

function useReplaySeek(props: GameReplayScreenViewProps) {
  const last = () => props.moves.length;
  const seek = (ply: number): boolean => {
    const next = Math.min(last(), Math.max(0, ply));
    if (next === props.ply) return false;
    props.onSeek(next);
    return true;
  };
  useDocumentShortcuts({
    enabled: () => last() > 0,
    onKeyDown: (event) => {
      if (event.key === 'ArrowLeft') return seek(props.ply - 1);
      if (event.key === 'ArrowRight') return seek(props.ply + 1);
      if (event.key === 'Home') return seek(0);
      if (event.key === 'End') return seek(last());
      return undefined;
    },
  });
  return { last, seek };
}

function ReplaySteps(props: GameReplayScreenViewProps): JSX.Element {
  const { last, seek } = useReplaySeek(props);
  return (
    <Show when={last() > 0}>
      <Show
        when={!props.directBoard}
        fallback={
          <P variant="caption">
            <Trans>
              Tap the left or right half to step. Swipe across the board to
              jump.
            </Trans>
          </P>
        }
      >
        <GameMoveSteps
          aria-label={t`Moves`}
          testId="game-history-review-steps"
          shown={props.ply}
          last={last()}
          onSeek={seek}
          labels={{
            first: t`Go to the start`,
            back: t`Previous move`,
            forward: t`Next move`,
            last: t`Go to the final position`,
          }}
          testIds={{
            first: 'game-history-review-first',
            back: 'game-history-review-back',
            forward: 'game-history-review-forward',
            last: 'game-history-review-last',
          }}
        />
      </Show>
      <Show when={props.directBoard}>
        <ReplayPracticeButton {...props} />
      </Show>
      <CoachReviewCommands
        review={props.review}
        ply={props.ply}
        onSeek={props.onSeek}
      />
    </Show>
  );
}

function ReplayCoach(props: GameReplayScreenViewProps): JSX.Element {
  return (
    <Show
      when={props.review}
      fallback={<ReplayPrompt ply={props.ply} total={props.moves.length} />}
    >
      {(review) => (
        <CoachReviewPanel
          review={review()}
          ply={props.ply}
          onSeek={props.onSeek}
          opened={props.reportOpen !== false}
        />
      )}
    </Show>
  );
}

function ReplayAvatar(props: {
  readonly player: GameReplayPlayer;
  readonly people?: FramePeople | undefined;
}): JSX.Element {
  const size = GAME_PLAYER_CHIP_AVATAR_SIZE;
  return (
    <Switch fallback={<Avatar size={size} />}>
      <Match when={props.player.bot}>
        <Avatar size={size} kind="bot" />
      </Match>
      <Match when={props.player.person !== ''}>
        <FramePersonAvatar
          person={props.player.person}
          plainName={props.player.plainName}
          size={size}
          people={props.people}
        />
      </Match>
    </Switch>
  );
}

function ReplaySeat(
  props: GameReplayScreenViewProps & { readonly player: GameReplayPlayer }
): JSX.Element {
  const won = () =>
    props.ply === props.moves.length &&
    props.player.winner &&
    props.players.some((p) => !p.winner);
  return (
    <GamePlayerChip
      name={props.player.plainName}
      nameContent={
        <HistoryPlayers
          players={[props.player]}
          played={false}
          people={props.people}
        />
      }
      avatar={<ReplayAvatar player={props.player} people={props.people} />}
      swatch={props.player.swatch}
      swatchLabel={props.player.sideLabel}
      nameTag={
        <Show when={props.player.you}>
          <OwnSeatMark />
        </Show>
      }
      tags={
        <Show when={won()}>
          <Badge intent="success" label={<Trans>Winner</Trans>} />
        </Show>
      }
    />
  );
}

function ReplayPlayers(props: GameReplayScreenViewProps): JSX.Element {
  const shown = createMemo(() => [
    ...props.players.filter((player) => player.you),
    ...props.players.filter((player) => !player.you),
  ]);
  return (
    <GamePlayerRail
      aria-label={t`Players`}
      dataSet={{ testid: 'game-history-review-players' }}
    >
      <For each={shown()}>
        {(player) => <ReplaySeat {...props} player={player} />}
      </For>
    </GamePlayerRail>
  );
}

function ReplaySubtitle(props: GameReplayScreenViewProps): JSX.Element {
  const ago = useRelativeTimeLabel(() => props.endedAt ?? '');
  return (
    <>
      <Show when={props.outcome === null} fallback={<Trans>Your game</Trans>}>
        <Trans>Watched</Trans>
      </Show>
      <Show when={props.endedAt !== null}> · {ago()}</Show>
    </>
  );
}

/**
 * Replaying one finished game from History and stats, presentational: who
 * played and how it ended above the game's own board (`board`), the
 * position shown in words under it, the four steps (and the arrow keys),
 * and every move to jump to.
 */
export function GameReplayScreenView(
  props: GameReplayScreenViewProps
): JSX.Element {
  const opponents = createMemo(() =>
    props.outcome === null
      ? props.players
      : props.players.filter((player) => !player.you)
  );
  return (
    <GameScreen
      screenId="game-replay"
      title={
        <HistoryPlayers
          players={opponents()}
          played={props.outcome !== null}
          people={props.people}
        />
      }
      subtitle={<ReplaySubtitle {...props} />}
      actions={
        <Button
          title={<Trans>All games</Trans>}
          size="sm"
          variant="outline"
          intent="neutral"
          icon={ArrowLeftIcon}
          onClick={() => props.onBack()}
          dataSet={{ testid: 'game-history-review-back-to-list' }}
        />
      }
    >
      <FixedGameSession
        status={<ShownPosition {...props} />}
        statusSpokenOnly={props.review != null}
        coach={<ReplayCoach {...props} />}
        actions={<ReplaySteps {...props} />}
        history={<ReplayMoveStrip {...props} />}
      >
        {(information) => (
          <GameBoardStage
            information={information}
            tools={
              <Show when={!props.directBoard}>
                <ReplayPracticeButton {...props} />
              </Show>
            }
            players={<ReplayPlayers {...props} />}
          >
            {props.board}
          </GameBoardStage>
        )}
      </FixedGameSession>
    </GameScreen>
  );
}

function ReplayPracticeButton(props: GameReplayScreenViewProps): JSX.Element {
  return (
    <Show when={props.onStudy && props.moves.length > 0}>
      <Button
        size="sm"
        title={<Trans>Practice</Trans>}
        onClick={() => props.onStudy?.()}
        dataSet={{ testid: 'game-history-practice' }}
      />
    </Show>
  );
}
