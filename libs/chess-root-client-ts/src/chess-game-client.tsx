import { chessGameShared } from '@libs/chess-game-shared-ts/chess-game';
import { chessPuzzlesClient } from '@libs/chess-puzzle-client-ts/chess-puzzles-client';
import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { chessPresentation, loadChessBoard } from './chess-game-presentation';
import { chessLesson } from './chess-lesson';
import { chessSettings } from './chess-settings';

export const chessGameClient = defineGameClient({
  shared: chessGameShared,
  title: 'Chess',
  caption: 'Puzzles, stats, and game sessions',
  tile: 'checkered',
  subtitle: () => <Trans>Choose how you want to play.</Trans>,
  lesson: chessLesson,
  loadBoardAssets: loadChessBoard,
  presentation: chessPresentation,
  puzzles: chessPuzzlesClient,
  quickActions: ['puzzles', 'matchmaking'],
  settings: chessSettings,
});
