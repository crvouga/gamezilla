import type {
  PuzzleCatalogueSource,
  PuzzlesCapability,
} from '@pkgs/turn-game-shared-ts/game-puzzles';
import {
  createTurnGames,
  type GameRules,
} from '@pkgs/turn-game-shared-ts/game-rules';

export const PUZZLE_NAMESPACE = 'puzzle-game/';

const rules: GameRules = {
  id: 'puzzle-game',
  recognizes: (position) => position === 'start',
  initial: () => 'start',
  play: () => null,
  replay: () => 'start',
  legal: () => [],
  canWin: () => false,
  moves: () => [],
};

const source: PuzzleCatalogueSource = {
  key: 'puzzle-test-file',
  name: 'puzzle test file',
  acceptsHeader: () => true,
  read: () => null,
};

const puzzles: PuzzlesCapability = {
  namespace: PUZZLE_NAMESPACE,
  content: { validate: () => ({ ok: true }) },
  marks: (_position, action) => ({ from: null, to: action }),
  isCell: () => true,
  source,
};

/** The one registered game `puzzle-game`, which offers puzzles and starts at `start`. */
export const PUZZLE_TURN_GAMES = createTurnGames([
  { rules, capabilities: { puzzles } },
]);
