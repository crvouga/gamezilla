import type { PuzzleFeedConfig } from '@libs/game-puzzle-shared-ts/feed-config';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { Accessor } from 'solid-js';

export type PuzzleFeedConfigSetter = (
  next: PuzzleFeedConfig | ((prev: PuzzleFeedConfig) => PuzzleFeedConfig)
) => void;

export type PuzzleFeedState = {
  readonly config: Accessor<PuzzleFeedConfig>;
  readonly setConfig: PuzzleFeedConfigSetter;
  readonly poolReady: Accessor<boolean>;
  readonly configReady: Accessor<boolean>;
};

export const PuzzleFeedContext = defineContext<PuzzleFeedState>('PuzzleFeed');

export function usePuzzleFeedState(): PuzzleFeedState {
  return PuzzleFeedContext.use();
}
