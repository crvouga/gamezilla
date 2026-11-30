import type { ChessBoardProps } from '@pkgs/chess-board-root-shared-ts/chess-board-types';

export type ExampleConfig = ChessBoardProps & {
  readonly motionCapabilities?: {
    readonly reducedMotion?: boolean;
    readonly lowEnd?: boolean;
    readonly webAnimations?: boolean;
  };
};
