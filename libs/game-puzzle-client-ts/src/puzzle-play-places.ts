import type { SolveStatus } from '@libs/game-puzzle-shared-ts/solve-status';
import {
  defineScreenPlaces,
  type ScreenPlaces,
} from '@pkgs/turn-game-client-ts/screen-places';

export type PuzzlePlayStage =
  | 'loading'
  | 'offline'
  | 'limited'
  | 'empty'
  | 'waiting'
  | 'playing'
  | 'finished';

export type PuzzlePlayPick = Exclude<PuzzlePlayStage, 'finished'>;

export type PuzzleFeedSettingScreen =
  | 'feed-target'
  | 'feed-history'
  | 'feed-themes'
  | 'feed-advance';

export type PuzzlePlayPlace = {
  readonly screen:
    | 'status'
    | 'play'
    | 'line'
    | 'result'
    | 'feed'
    | PuzzleFeedSettingScreen;
};

export const PUZZLE_FEED_SCREENS = [
  'feed',
  'feed-target',
  'feed-history',
  'feed-themes',
  'feed-advance',
] as const satisfies readonly PuzzlePlayPlace['screen'][];

const STATUS: PuzzlePlayPlace = { screen: 'status' };
const WITHOUT_PUZZLE = ['status', ...PUZZLE_FEED_SCREENS] as const;

export function isPuzzleBoardPlace(place: PuzzlePlayPlace): boolean {
  return (
    place.screen === 'play' ||
    place.screen === 'line' ||
    place.screen === 'result'
  );
}

export function isPuzzleFeedPlace(place: PuzzlePlayPlace): boolean {
  return PUZZLE_FEED_SCREENS.some((screen) => screen === place.screen);
}

const PLAY_SCREENS: readonly string[] = [
  'status',
  'play',
  'line',
  'result',
  ...PUZZLE_FEED_SCREENS,
];

function isPuzzlePlayPlace(value: unknown): value is PuzzlePlayPlace {
  if (typeof value !== 'object' || value === null || !('screen' in value))
    return false;
  const screen: unknown = value.screen;
  return typeof screen === 'string' && PLAY_SCREENS.includes(screen);
}

export const PUZZLE_PLAY_PLACES: ScreenPlaces<
  PuzzlePlayStage,
  PuzzlePlayPlace
> = defineScreenPlaces<PuzzlePlayStage, PuzzlePlayPlace>({
  home: {
    loading: STATUS,
    offline: STATUS,
    limited: STATUS,
    empty: STATUS,
    waiting: STATUS,
    playing: { screen: 'play' },
    finished: { screen: 'result' },
  },
  screens: {
    loading: WITHOUT_PUZZLE,
    offline: WITHOUT_PUZZLE,
    limited: WITHOUT_PUZZLE,
    empty: WITHOUT_PUZZLE,
    waiting: ['status'],
    playing: ['play', 'line', ...PUZZLE_FEED_SCREENS],
    finished: ['result', 'line', ...PUZZLE_FEED_SCREENS],
  },
  parent: (place) =>
    place.screen !== 'feed' && isPuzzleFeedPlace(place)
      ? { screen: 'feed' }
      : null,
  isPlace: isPuzzlePlayPlace,
});

export function isPuzzleOver(status: SolveStatus): boolean {
  return status === 'solved' || status === 'revealed' || status === 'skipped';
}

export function puzzlePlayStageOf(args: {
  readonly pick: PuzzlePlayPick;
  readonly status: SolveStatus;
  readonly spectator: boolean;
}): PuzzlePlayStage {
  if (args.pick !== 'playing') return args.pick;
  return !args.spectator && isPuzzleOver(args.status) ? 'finished' : 'playing';
}
