import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import { relayRoom } from './relay-room';
import { sokobanPuzzleContent } from './sokoban-puzzle-content';

export const sokobanGameShared = defineGame({
  id: 'sokoban',
  own: relayRoom,
  puzzleContent: sokobanPuzzleContent,
});
