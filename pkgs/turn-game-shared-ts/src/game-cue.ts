export const LIFECYCLE_CUES = [
  'searching',
  'match-found',
  'game-start',
  'your-turn',
  'opponent-joined',
  'opponent-left',
  'countdown-tick',
  'countdown-final',
  'low-on-time',
  'time-expired',
  'win',
  'lose',
  'draw',
  'resign',
  'game-end',
  'draw-offer',
  'rematch',
  'spectator-joined',
  'refused',
] as const;

export const TABLE_CUES = [
  'select',
  'deselect',
  'move',
  'capture',
  'place',
  'push',
  'drop',
  'land',
  'shot-fired',
  'hit',
  'miss',
  'sunk',
  'sonar-ping',
  'ship-place',
  'ship-rotate',
  'card-deal',
  'card-play',
  'trick-taken',
  'hearts-broken',
  'shoot-the-moon',
  'wall-placed',
  'path-extend',
  'pair-connected',
  'path-cut',
  'word-accepted',
  'word-rejected',
  'crate-home',
  'serve',
  'bounce-paddle',
  'bounce-wall',
  'steer',
  'crash',
  'point',
  'danger',
  'combo',
] as const;

export const PUZZLE_CUES = [
  'puzzle-correct',
  'puzzle-wrong',
  'puzzle-solved',
  'pack-completed',
  'puzzle-hint',
  'rating-gain',
  'rating-loss',
] as const;

export const GAME_CUES = [
  ...LIFECYCLE_CUES,
  ...TABLE_CUES,
  ...PUZZLE_CUES,
] as const;

export type LifecycleCue = (typeof LIFECYCLE_CUES)[number];
export type TableCue = (typeof TABLE_CUES)[number];
export type PuzzleCue = (typeof PUZZLE_CUES)[number];
export type GameCue = (typeof GAME_CUES)[number];

export const GAME_AMBIENCE_THEMES = ['battleship-ocean'] as const;
export type GameAmbienceTheme = (typeof GAME_AMBIENCE_THEMES)[number];

export const GAME_CUE_MOVERS = ['viewer', 'opponent', 'watcher'] as const;
export type GameCueMover = (typeof GAME_CUE_MOVERS)[number];

export type GameCueTransition = {
  readonly before: string | null;
  readonly after: string;
  readonly action: string | null;
  readonly mover: GameCueMover;
  readonly definition?: string | undefined;
};

export type GameCues =
  | ((transition: GameCueTransition) => readonly TableCue[])
  | 'board-owned';

const TABLE_CUE_NAMES: ReadonlySet<string> = new Set(TABLE_CUES);

export function isTableCue(value: string): value is TableCue {
  return TABLE_CUE_NAMES.has(value);
}

export function assertGameCues(gameId: string, cues: unknown): void {
  if (typeof cues === 'function' || cues === 'board-owned') return;
  throw new Error(
    `${gameId}: presentation.cues must be a function from a position transition to the table cues it makes, or 'board-owned' for a board that plays its own sound`
  );
}
