import {
  CHESS_TURN_GAMES,
  chessTurnGame,
} from '@libs/chess-game-shared-ts/chess-game';
import {
  type CoachedGameStoryArgs,
  type CoachReviewStoryArgs,
  type LiveCoachStoryArgs,
  renderCoachedGame,
  renderCoachedResult,
  renderCoachReview,
  renderLiveCoachedGame,
} from '@libs/game-session-client-ts/coach-review-story.example';
import type { JSX } from '@solidjs/web';
import { chessCoach } from './chess-coach';
import { ChessGameBoard, chessPresentation } from './chess-game-presentation';

const REVIEWED = [
  'e2e4',
  'e7e5',
  'g1f3',
  'd7d6',
  'f1c4',
  'c8g4',
  'b1c3',
  'g7g6',
  'f3e5',
  'g4d1',
  'c4f7',
  'e8e7',
  'c3d5',
];

const GAME = {
  title: 'Chess',
  coach: chessCoach,
  moves: chessTurnGame.rules.moves(chessTurnGame.rules.initial(), '', REVIEWED),
  board: (shown: {
    readonly position: string;
    readonly lastAction: string | null;
    readonly suggested: string | null;
  }) => (
    <ChessGameBoard
      {...shown}
      orientation="white"
      interactive={false}
      sound={false}
      syncKey={0}
      onAction={() => undefined}
      testId="review-board"
      setup={null}
      hand={null}
      committed={[]}
      commitment={null}
    />
  ),
};

const COACHED = [
  'e2e4',
  'e7e5',
  'g1f3',
  'd7d6',
  'f1c4',
  'c8g4',
  'b1c3',
  'g7g6',
];
const COACHED_MOVES = chessTurnGame.rules.moves(
  chessTurnGame.rules.initial(),
  '',
  COACHED
);

export type CoachedArgs = CoachedGameStoryArgs & {
  readonly suggested: string | null;
};

export function ChessReviewStory(props: CoachReviewStoryArgs): JSX.Element {
  return renderCoachReview(GAME, props);
}

export function ChessResultStory(): JSX.Element {
  return renderCoachedResult(GAME, REVIEWED.length);
}

export function ChessCoachedGameStory(props: CoachedArgs): JSX.Element {
  return renderCoachedGame(
    {
      title: 'Chess',
      moves: COACHED_MOVES.map((move) => move.label),
      board: (
        <ChessGameBoard
          position={COACHED_MOVES.at(-1)?.after ?? ''}
          lastAction={COACHED.at(-1) ?? null}
          suggested={props.suggested}
          orientation="white"
          interactive
          sound={false}
          syncKey={0}
          onAction={() => undefined}
          testId="coach-board"
          setup={null}
          hand={null}
          committed={[]}
          commitment={null}
        />
      ),
    },
    { ...props, line: props }
  );
}

const FOLLOWED = [
  'e2e4',
  'e7e5',
  'g1f3',
  'd7d6',
  'f1c4',
  'b8c6',
  'e1g1',
  'c8g4',
  'h2h3',
  'g4h5',
  'b1c3',
  'c6d4',
  'f3e5',
  'h5d1',
  'c4f7',
  'e8e7',
  'c3d5',
];

export function ChessLiveCoachStory(props: LiveCoachStoryArgs): JSX.Element {
  return renderLiveCoachedGame(
    {
      title: GAME.title,
      board: GAME.board,
      moves: chessTurnGame.rules.moves(
        chessTurnGame.rules.initial(),
        '',
        FOLLOWED
      ),
      games: CHESS_TURN_GAMES,
      presentation: { ...chessPresentation, id: chessTurnGame.rules.id },
    },
    props
  );
}
