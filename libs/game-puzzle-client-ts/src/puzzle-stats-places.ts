import {
  defineScreenPlaces,
  type ScreenPlaces,
} from '@pkgs/turn-game-client-ts/screen-places';

export type PuzzleStatsStage = 'loading' | 'ready';

export type PuzzleStatsPlace = {
  readonly screen: 'summary' | 'trend' | 'log';
};

function isPuzzleStatsPlace(value: unknown): value is PuzzleStatsPlace {
  if (typeof value !== 'object' || value === null || !('screen' in value))
    return false;
  const screen: unknown = value.screen;
  return screen === 'summary' || screen === 'trend' || screen === 'log';
}

export const PUZZLE_STATS_PLACES: ScreenPlaces<
  PuzzleStatsStage,
  PuzzleStatsPlace
> = defineScreenPlaces<PuzzleStatsStage, PuzzleStatsPlace>({
  home: {
    loading: { screen: 'summary' },
    ready: { screen: 'summary' },
  },
  screens: {
    loading: ['summary'],
    ready: ['summary', 'trend', 'log'],
  },
  parent: () => null,
  isPlace: isPuzzleStatsPlace,
});

export function puzzleStatsStageOf(args: {
  readonly loading: boolean;
}): PuzzleStatsStage {
  return args.loading ? 'loading' : 'ready';
}
