import {
  defineScreenPlaces,
  type ScreenPlaces,
} from '@pkgs/turn-game-client-ts/screen-places';

export type PuzzleStatsStage = 'loading' | 'ready';

export type PuzzleStatsPlace = {
  readonly screen: 'summary' | 'trend' | 'log';
};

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
});

export function puzzleStatsStageOf(args: {
  readonly loading: boolean;
}): PuzzleStatsStage {
  return args.loading ? 'loading' : 'ready';
}
