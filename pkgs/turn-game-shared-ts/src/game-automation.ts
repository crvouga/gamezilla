import type { Random } from '@pkgs/uuid-shared-ts/create-id';
import type {
  BotDifficulty,
  GamePositionRules,
  GameRules,
  GameSide,
} from './game-rules';

export type TurnAutomation<Ui> = {
  readonly rules: GameRules;
  readonly choose: (
    position: string,
    random: () => number,
    hand: string | null,
    strength?: BotDifficulty
  ) => string | null;
  readonly perform: (ui: Ui, board: string, action: string) => Promise<void>;
  readonly arrange?: (ui: Ui, board: string, setup: string) => Promise<void>;
};

export type ContinuousAutomation<Ui> = {
  readonly intervalMs: number;
  readonly choose: (
    position: string,
    side: GameSide,
    context: {
      readonly elapsedMs: number;
      readonly random: Random;
      readonly strength?: BotDifficulty;
    }
  ) => unknown | null;
  readonly parseInput: (value: unknown) => unknown | null;
  readonly perform: (
    ui: Ui,
    board: string,
    side: GameSide,
    input: unknown
  ) => Promise<void>;
};

export type GameAutomation<Ui> = {
  readonly rules: GamePositionRules;
  readonly turns?: TurnAutomation<Ui>;
  readonly continuous?: ContinuousAutomation<Ui>;
};
