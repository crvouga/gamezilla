import {
  type GameSession,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { TurnGamesProvider } from '@pkgs/turn-game-client-ts/turn-games-context';
import type {
  CoachWords,
  GameCoach,
  MoveVerdict,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type { GamePresentation } from '@pkgs/turn-game-shared-ts/game-presentation';
import type {
  RecordedMove,
  TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, untrack } from 'solid-js';
import { fn } from 'storybook/test';
import type { CoachReview, CoachReviewSide } from './coach-review-view';
import { FrameStory } from './game-frame-board.example';
import { FRAME_NO_PLAY } from './game-frame-empty';
import {
  AVERY,
  BOT,
  FRAME_OVER,
  FRAME_PLAYING,
  frameArgs,
  playSeat,
  record,
  STANDINGS,
  status,
} from './game-frame-story.example';
import type { FrameCoach } from './game-frame-view-types';
import {
  type GameReplayPlayer,
  GameReplayScreenView,
} from './game-replay-screen-view';
import { PlayBotsScreenView } from './play-bots-screen-view';
import { useLiveCoach } from './use-live-coach';

const SIDES: readonly CoachReviewSide[] = [
  { side: 'white', name: 'You', you: true },
  { side: 'black', name: 'Bot', you: false },
];

const PLAYERS: readonly GameReplayPlayer[] = [
  {
    person: 'avery',
    plainName: 'avery',
    bot: false,
    local: false,
    sideLabel: 'White',
    swatch: { mark: '○' },
    winner: true,
    you: true,
  },
  {
    person: '',
    plainName: 'Bot (medium)',
    bot: true,
    local: false,
    sideLabel: 'Black',
    swatch: { mark: '●' },
    winner: false,
    you: false,
  },
];

export type CoachReviewStoryArgs = {
  readonly ply: number;
  readonly read?: number | undefined;
  readonly report: boolean;
};

export type CoachReviewStoryGame = {
  readonly coach: GameCoach;
  readonly moves: readonly RecordedMove[];
  readonly board: (shown: {
    readonly position: string;
    readonly lastAction: string | null;
    readonly suggested: string | null;
  }) => JSX.Element;
};

function readWhole(game: CoachReviewStoryGame): readonly MoveVerdict[] {
  const reviewer = game.coach.review({ moves: game.moves, viewer: 'white' });
  return game.moves.flatMap(() => reviewer.next() ?? []);
}

function summaryOf(
  game: CoachReviewStoryGame,
  verdicts: readonly MoveVerdict[]
): CoachWords {
  return verdicts.length < game.moves.length
    ? game.coach.reading('game')
    : game.coach.recap({
        id: 'game',
        viewer: 'white',
        outcome: 'won',
        verdicts,
      });
}

function positionAt(moves: readonly RecordedMove[], ply: number): string {
  return ply === 0
    ? present(moves[0], 'the first move').before
    : present(moves[ply - 1], 'the move shown').after;
}

function replayMoves(moves: readonly RecordedMove[]) {
  return moves.map((move, index) => ({
    label: move.label,
    sideLabel: index % 2 === 0 ? 'White' : 'Black',
    swatch: { mark: index % 2 === 0 ? '○' : '●' },
  }));
}
export function renderCoachReview(
  game: CoachReviewStoryGame,
  args: CoachReviewStoryArgs
): JSX.Element {
  const verdicts = readWhole(game);
  const [ply, setPly] = createSignal(args.ply);
  const [pointed, point] = createSignal<MoveVerdict | null>(null);
  const better = () => pointed()?.better ?? null;
  const review = createMemo(
    (): CoachReview => ({
      id: 'game',
      total: game.moves.length,
      verdicts: verdicts.slice(0, args.read ?? game.moves.length),
      summary: summaryOf(game, verdicts.slice(0, args.read)),
      sides: SIDES,
      pointed:
        better() === null
          ? null
          : {
              ply: ply(),
              label: better()?.label ?? '',
              reason: better()?.reason ?? '',
            },
      onPoint: (verdict) => {
        point(verdict);
        if (verdict !== null) setPly(verdict.ply - 1);
      },
    })
  );
  const position = () => positionAt(game.moves, ply());
  return (
    <GameReplayScreenView
      players={PLAYERS}
      outcome="won"
      endedAt={null}
      ply={ply()}
      moves={replayMoves(game.moves)}
      moveHeading=""
      position={position()}
      review={review()}
      reportOpen={args.report}
      onSeek={(next) => {
        point(null);
        setPly(next);
      }}
      onBack={() => undefined}
      board={game.board({
        get position() {
          return position();
        },
        get lastAction() {
          return game.moves[ply() - 1]?.action ?? null;
        },
        get suggested() {
          return better()?.action ?? null;
        },
      })}
    />
  );
}

export type CoachedGameStoryArgs = FrameCoach['line'] & {
  readonly canHint: boolean;
  readonly onHint: () => void;
};

export const COACHED_GAME_ARGS = {
  canHint: true,
  onHint: fn(),
};

const WHITE = { sideLabel: 'White', swatch: { mark: '○' } };
const BLACK = { sideLabel: 'Black', swatch: { mark: '●' } };

export function renderCoachedGame(
  game: {
    readonly title: string;
    readonly moves: readonly string[];
    readonly board: JSX.Element;
  },
  coach: FrameCoach
): JSX.Element {
  return (
    <FrameStory
      {...frameArgs()}
      {...FRAME_PLAYING}
      view={PlayBotsScreenView}
      title={game.title}
      boardFit="square"
      status={status({ lineup: 'White: avery. Black: Bot (medium).' })}
      table={{
        shape: 'strip',
        near: playSeat({ ...AVERY, ...WHITE }, { deciding: true }),
        others: [playSeat({ ...BOT, ...BLACK })],
      }}
      play={{ ...FRAME_NO_PLAY, canResign: true }}
      record={{ ...record(game.moves), moveHeading: '', movers: [] }}
      coach={coach}
      board={game.board}
    />
  );
}

export type LiveCoachStoryGame = Omit<CoachReviewStoryGame, 'coach'> & {
  readonly title: string;
  readonly games: TurnGames;
  readonly presentation: GamePresentation<JSX.Element>;
};

export type LiveCoachStoryArgs = {
  readonly from: number;
  readonly everyMs: number;
};

function sessionAt(game: LiveCoachStoryGame, ply: number): GameSession {
  const position = positionAt(game.moves, ply);
  return {
    ...newGameSession({ id: 'live', creator: 'avery', position }),
    mode: 'vs-bot',
    status: 'active',
    black: { kind: 'bot', person: '' },
    turn: ply % 2 === 0 ? 'white' : 'black',
    fen: position,
    moves: game.moves
      .slice(0, ply)
      .map((move) => ({ uci: move.action ?? '', san: move.label })),
  };
}

function usePlayedOut(props: {
  readonly from: number;
  readonly everyMs: number;
  readonly game: LiveCoachStoryGame;
}) {
  const timers = useTimers();
  const [ply, setPly] = createSignal(untrack(() => props.from));
  createEffect(
    () => (ply() < props.game.moves.length ? props.everyMs : 0),
    (everyMs) => {
      if (everyMs === 0) return undefined;
      const next = timers.setInterval(
        () => setPly((now) => Math.min(now + 1, props.game.moves.length)),
        everyMs
      );
      return () => timers.clearInterval(next);
    }
  );
  return createMemo(() => sessionAt(props.game, ply()));
}

const SILENT_COACH: FrameCoach = {
  line: { message: '', mood: 'thinking', thinking: true },
  canHint: false,
  onHint: () => undefined,
};

function LiveCoachedGame(
  props: LiveCoachStoryArgs & { readonly game: LiveCoachStoryGame }
): JSX.Element {
  const session = usePlayedOut(props);
  const live = useLiveCoach({ current: session, mySide: () => 'white' });
  const board = untrack(() =>
    props.game.board({
      get position() {
        return session().fen;
      },
      get lastAction() {
        return session().moves.at(-1)?.uci ?? null;
      },
      get suggested() {
        return live.pointed();
      },
    })
  );
  const coach = createMemo(() => live.coach() ?? SILENT_COACH);
  return (
    <>
      {renderCoachedGame(
        {
          title: props.game.title,
          get moves() {
            return session().moves.map((move) => move.san);
          },
          board,
        },
        {
          get line() {
            return coach().line;
          },
          get canHint() {
            return coach().canHint;
          },
          get onHint() {
            return coach().onHint;
          },
        }
      )}
    </>
  );
}

export function renderLiveCoachedGame(
  game: LiveCoachStoryGame,
  args: LiveCoachStoryArgs
): JSX.Element {
  return (
    <TurnGamesProvider rules={game.games} presentations={[game.presentation]}>
      <LiveCoachedGame {...args} game={game} />
    </TurnGamesProvider>
  );
}

export function renderCoachedResult(
  game: CoachReviewStoryGame & { readonly title: string },
  read: number
): JSX.Element {
  const moves = game.moves.map((move) => move.label);
  const verdicts = readWhole(game).slice(0, read);
  const coachReview: CoachReview = {
    id: 'game',
    total: game.moves.length,
    verdicts,
    summary: summaryOf(game, verdicts),
    sides: SIDES,
    pointed: null,
    onPoint: () => undefined,
  };
  return (
    <FrameStory
      {...frameArgs()}
      {...FRAME_OVER}
      view={PlayBotsScreenView}
      title={game.title}
      boardFit="square"
      status={status({
        lineup: 'White: avery. Black: Bot (medium).',
        description: 'Checkmate.',
      })}
      table={{
        shape: 'strip',
        near: playSeat({ ...AVERY, ...WHITE }),
        others: [playSeat({ ...BOT, ...BLACK })],
      }}
      result={{
        headline: 'You won',
        note: null,
        scoreLabel: null,
        standings: STANDINGS.map((row) =>
          row.you ? row : { ...row, name: BOT.plainName, holder: BOT.holder }
        ),
      }}
      record={{ ...record(moves), moveHeading: '', movers: [] }}
      coachReview={coachReview}
      board={game.board({
        position: positionAt(game.moves, game.moves.length),
        lastAction: game.moves.at(-1)?.action ?? null,
        suggested: null,
      })}
    />
  );
}
