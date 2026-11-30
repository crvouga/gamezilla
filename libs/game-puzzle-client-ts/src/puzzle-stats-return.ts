import { defineContext } from '@pkgs/solid-context-client-ts/define-context';

export type PuzzleStatsReturn = {
  toLog: boolean;
};

export const PuzzleStatsReturnContext =
  defineContext<PuzzleStatsReturn>('PuzzleStatsReturn');
