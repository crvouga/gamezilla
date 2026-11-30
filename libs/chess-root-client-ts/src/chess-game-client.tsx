import { chessGameShared } from '@libs/chess-game-shared-ts/chess-game';
import { chessPuzzlesClient } from '@libs/chess-puzzle-client-ts/chess-puzzles-client';
import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { chessPresentation } from './chess-game-presentation';
import { chessLesson } from './chess-lesson';

/**
 * Chess contributes its board, notation, themes, sounds and puzzle coach.
 */
export const chessGameClient = defineGameClient({
  shared: chessGameShared,
  title: 'Chess',
  caption: 'Puzzles, stats, and game sessions',
  tile: 'checkered',
  subtitle: () => <Trans>Choose how you want to play.</Trans>,
  lesson: chessLesson,
  presentation: chessPresentation,
  puzzles: chessPuzzlesClient,
});
