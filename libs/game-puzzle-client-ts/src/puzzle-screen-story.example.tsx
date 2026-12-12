import type { PuzzleCompletion } from '@libs/game-puzzle-shared-ts/completion';
import { DEFAULT_PUZZLE_FEED_CONFIG } from '@libs/game-puzzle-shared-ts/feed-config';
import type { PuzzleHistoryPly } from '@libs/game-puzzle-shared-ts/move-history';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import {
  CellGridBoard,
  type CellGridCell,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { BoardFit } from '@pkgs/game-ui-client-ts/board-fit';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { fn } from 'storybook/test';
import { createJSXDecorator } from 'storybook-solidjs-vite';
import type { PuzzleBoardMarks } from './puzzle-client';
import { PuzzleMoveHistory } from './puzzle-move-history';
import type {
  PuzzleFeedSettingsModel,
  PuzzleLineModel,
  PuzzleResultModel,
  PuzzleStageScreenViewProps,
} from './puzzle-play-screen-model';
import { PuzzleStageScreenView } from './puzzle-stage-screen-view';
import type { PuzzleMoveWriting } from './use-puzzle-notation';

export const STORY_FEED_CONFIG = DEFAULT_PUZZLE_FEED_CONFIG;

const STORY_THEME_LABELS: Readonly<Record<string, string>> = {
  mate: 'Checkmate',
  mateIn2: 'Mate in 2',
  opening: 'Opening',
  sacrifice: 'Sacrifice',
  fork: 'Fork',
  pin: 'Pin',
  skewer: 'Skewer',
  discoveredAttack: 'Discovered attack',
  endgame: 'Endgame',
  middlegame: 'Middlegame',
  kingsideAttack: 'Kingside attack',
  veryLong: 'Very long',
};

const storyThemeLabel = (theme: string): string =>
  STORY_THEME_LABELS[theme] ?? theme;

export const STORY_FEED: PuzzleFeedSettingsModel = {
  status: 'ready',
  config: DEFAULT_PUZZLE_FEED_CONFIG,
  target: 1500,
  profileRating: 1500,
  matched: 1240,
  total: 3000,
  themes: {
    choices: Object.keys(STORY_THEME_LABELS),
    label: storyThemeLabel,
  },
  onChange: fn(),
};

const WRITING: PuzzleMoveWriting = {
  notation: () => 'san',
  format: (label) => label,
  moveNumber: (before, plyIndex) => {
    const fields = before.split(' ');
    const number = fields[5] ?? '1';
    if (fields[1] === 'b') return plyIndex === 0 ? `${number}…` : null;
    return `${number}.`;
  },
};

const noop = (): void => {};

export const withScreenFrame = createJSXDecorator((Story) => (
  <StackVertical grow minHeight="none">
    <Story />
  </StackVertical>
));

export function StoryReviewBoard(props: {
  readonly plies: readonly PuzzleHistoryPly[];
  readonly selectedSolveIdx: number;
  readonly board: (size: number) => JSX.Element;
}): JSX.Element {
  return (
    <BoardFit
      height="bounded"
      testId={Handles.chessPuzzleBoardFrame}
      footer={
        <PuzzleMoveHistory
          plies={props.plies}
          selectedSolveIdx={props.selectedSolveIdx}
          interactive
          writing={WRITING}
          onSeek={noop}
          nav={{
            canGoBack: props.selectedSolveIdx > 0,
            canGoForward: props.selectedSolveIdx < props.plies.length,
            onNavigate: noop,
          }}
        />
      }
    >
      {(size) => props.board(size())}
    </BoardFit>
  );
}

const SETUP_POSITION =
  'rn1qkbnr/ppp2ppp/3p4/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R b KQkq - 3 4';

export const STORY_LINE = {
  start:
    'rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5',
  afterNxe5:
    'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P1b1/2N5/PPPP1PPP/R1BQK2R b KQkq - 0 5',
  afterBxd1:
    'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P3/2N5/PPPP1PPP/R1BbK2R w KQkq - 0 6',
  afterBxf7: 'rn1qkbnr/ppp2B1p/3p2p1/4N3/4P3/2N5/PPPP1PPP/R1BbK2R b KQkq - 0 6',
  afterKe7: 'rn1q1bnr/ppp1kB1p/3p2p1/4N3/4P3/2N5/PPPP1PPP/R1BbK2R w KQ - 1 7',
  mate: 'rn1q1bnr/ppp1kB1p/3p2p1/3NN3/4P3/8/PPPP1PPP/R1BbK2R b KQ - 2 7',
  wrong:
    'rn1qkbnr/ppp2p1p/3p2p1/3Np3/2B1P1b1/5N2/PPPP1PPP/R1BQK2R b KQkq - 1 5',
} as const;

export const STORY_PLIES: readonly PuzzleHistoryPly[] = [
  { plyIndex: 0, solveIdxAfter: 1, label: 'g6', before: SETUP_POSITION },
  { plyIndex: 1, solveIdxAfter: 2, label: 'Nxe5', before: STORY_LINE.start },
  {
    plyIndex: 2,
    solveIdxAfter: 3,
    label: 'Bxd1',
    before: STORY_LINE.afterNxe5,
  },
  {
    plyIndex: 3,
    solveIdxAfter: 4,
    label: 'Bxf7+',
    before: STORY_LINE.afterBxd1,
  },
  { plyIndex: 4, solveIdxAfter: 5, label: 'Ke7', before: STORY_LINE.afterBxf7 },
  { plyIndex: 5, solveIdxAfter: 6, label: 'Nd5#', before: STORY_LINE.afterKe7 },
];

const PIECES: Readonly<
  Record<string, { glyph: string; name: string; side: 'one' | 'two' }>
> = {
  K: { glyph: '\u265A\uFE0E', name: 'white king', side: 'one' },
  Q: { glyph: '\u265B\uFE0E', name: 'white queen', side: 'one' },
  R: { glyph: '\u265C\uFE0E', name: 'white rook', side: 'one' },
  B: { glyph: '\u265D\uFE0E', name: 'white bishop', side: 'one' },
  N: { glyph: '\u265E\uFE0E', name: 'white knight', side: 'one' },
  P: { glyph: '\u265F\uFE0E', name: 'white pawn', side: 'one' },
  k: { glyph: '\u265A\uFE0E', name: 'black king', side: 'two' },
  q: { glyph: '\u265B\uFE0E', name: 'black queen', side: 'two' },
  r: { glyph: '\u265C\uFE0E', name: 'black rook', side: 'two' },
  b: { glyph: '\u265D\uFE0E', name: 'black bishop', side: 'two' },
  n: { glyph: '\u265E\uFE0E', name: 'black knight', side: 'two' },
  p: { glyph: '\u265F\uFE0E', name: 'black pawn', side: 'two' },
};
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function rankSquares(rank: string): readonly string[] {
  return [...rank].flatMap((symbol) =>
    /\d/.test(symbol) ? Array<string>(Number(symbol)).fill('') : [symbol]
  );
}

function isHinted(square: string, marks: PuzzleBoardMarks): boolean {
  return (
    marks.hint === square ||
    marks.solution?.from === square ||
    marks.solution?.to === square
  );
}

function cellLabel(
  square: string,
  pieceName: string,
  wrong: boolean,
  hinted: boolean
): string {
  const wrongNote = wrong ? ', wrong move' : '';
  const hintNote = hinted ? ', hint' : '';
  return `${square}, ${pieceName}${wrongNote}${hintNote}`;
}

function cellEmphasis(
  wrong: boolean,
  hinted: boolean
): CellGridCell['emphasis'] {
  if (wrong) return 'refused';
  return hinted ? 'pending' : 'none';
}

function cellOf(
  square: string,
  symbol: string,
  marks: PuzzleBoardMarks
): CellGridCell {
  const piece = PIECES[symbol];
  const wrong = marks.wrong === square;
  const hinted = isHinted(square, marks);
  return {
    id: square,
    glyph: piece?.glyph ?? '',
    label: cellLabel(square, piece?.name ?? 'empty', wrong, hinted),
    tone: wrong ? 'critical' : piece === undefined ? 'open' : 'occupied',
    emphasis: cellEmphasis(wrong, hinted),
    identity: piece?.side,
    enabled: false,
  };
}

function positionCells(
  position: string,
  marks: PuzzleBoardMarks
): readonly CellGridCell[] {
  const placement = (position.split(' ')[0] ?? '').split('/');
  return RANKS.flatMap((rank, row) => {
    const squares = rankSquares(placement[row] ?? '8');
    return FILES.map((file, column) =>
      cellOf(`${file}${rank}`, squares[column] ?? '', marks)
    );
  });
}

const NO_MARKS: PuzzleBoardMarks = { wrong: null, hint: null, solution: null };

export type StoryPuzzleBoardProps = {
  readonly position: string;
  readonly testId: string;
  readonly marks?: PuzzleBoardMarks | undefined;
  readonly size: number;
  readonly lastAction?: string | null | undefined;
};

export function StoryPuzzleBoard(props: StoryPuzzleBoardProps): JSX.Element {
  return (
    <CellGridBoard
      boardTheme="checkered"
      label="Puzzle position"
      testId={props.testId}
      columnLabels={FILES}
      rowLabels={RANKS}
      cells={positionCells(props.position, props.marks ?? NO_MARKS)}
    />
  );
}

export type PuzzleScene = {
  readonly fen: string;
  readonly marks?: PuzzleBoardMarks;
  readonly plies: number;
  readonly selected?: number;
  readonly lastAction?: string;
};

export const STORY_SOLVED: PuzzleCompletion = {
  outcome: 'solved',
  ratingBefore: 1500,
  ratingAfter: 1516,
  delta: 16,
  streak: 3,
  puzzleRating: 1702,
  rated: true,
};

function isPuzzleScene(value: unknown): value is PuzzleScene {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'fen' in value &&
    typeof value.fen === 'string' &&
    'plies' in value &&
    typeof value.plies === 'number'
  );
}

const SOLVING_SCENE: PuzzleScene = {
  fen: STORY_LINE.start,
  plies: 1,
  lastAction: 'g7g6',
};

export const STORY_NO_RESULT: PuzzleResultModel = {
  completion: null,
  displayRating: 0,
  provisional: false,
  puzzleRating: 1702,
  themes: ['mate', 'opening', 'sacrifice'],
};

export const STORY_RESULT: PuzzleResultModel = {
  ...STORY_NO_RESULT,
  completion: STORY_SOLVED,
  displayRating: STORY_SOLVED.ratingAfter,
};

export function storyLine(args: {
  readonly count: number;
  readonly selected?: number | undefined;
  readonly awaiting?: boolean | undefined;
}): PuzzleLineModel {
  const selected = args.selected ?? args.count;
  return {
    plies: STORY_PLIES.slice(0, args.count),
    selectedSolveIdx: selected,
    interactive: true,
    awaiting: args.awaiting === true,
    writing: WRITING,
    nav: {
      canGoBack: selected > 0,
      canGoForward: selected < args.count,
      onNavigate: noop,
    },
    onSeek: noop,
  };
}

export const PUZZLE_PLAY_STORY_CONTROLS_EXCLUDE = [
  'coach',
  'speaker',
  'legend',
  'board',
  'line',
  'result',
  'share',
  'probe',
  'overlay',
] as const;

export type PuzzlePlayStoryArgs = PuzzleStageScreenViewProps;

export { PuzzleStageScreenView, type PuzzleStageScreenViewProps };

export const PUZZLE_PLAY_STORY_ARGS: PuzzleStageScreenViewProps = {
  statusKind: 'started',
  solverSide: 'White',
  coach: {
    message: 'Something on the board is undefended.',
    contextKey: 'start',
  },
  elapsedMs: 12_000,
  spectator: false,
  allowanceLabel: '',
  ratingChange: null,
  line: storyLine({ count: 1, awaiting: true }),
  status: 'solving',
  hintStage: 'none',
  canGoForward: false,
  onHint: fn(),
  onSolution: fn(),
  onRetry: fn(),
  onSkip: fn(),
  onNext: fn(),
  themeLabel: storyThemeLabel,
  result: STORY_NO_RESULT,
  share: { onShare: fn() },
};

function StoryPuzzlePlay(props: {
  readonly args: PuzzleStageScreenViewProps;
  readonly scene: PuzzleScene;
  readonly Board: (props: StoryPuzzleBoardProps) => JSX.Element;
}): JSX.Element {
  const Board = props.Board;
  return (
    <PuzzleStageScreenView
      {...props.args}
      line={storyLine({
        count: props.scene.plies,
        selected: props.scene.selected,
        awaiting: props.args.status === 'solving',
      })}
      board={(size) => (
        <Board
          position={props.scene.fen}
          testId="chess-puzzle-board"
          marks={props.scene.marks}
          size={size()}
          lastAction={props.scene.lastAction ?? null}
        />
      )}
    />
  );
}

export function renderPuzzlePlayScene(
  args: PuzzleStageScreenViewProps,
  context: { readonly parameters: Record<string, unknown> },
  Board: (props: StoryPuzzleBoardProps) => JSX.Element
): JSX.Element {
  const declared = context.parameters['puzzleScene'];
  const scene = isPuzzleScene(declared) ? declared : SOLVING_SCENE;
  return <StoryPuzzlePlay args={args} scene={scene} Board={Board} />;
}
