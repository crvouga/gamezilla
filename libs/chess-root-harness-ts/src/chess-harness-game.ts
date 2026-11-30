import { chessGameClient } from '@libs/chess-root-client-ts/chess-game-client';
import type { TurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { assertHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { chessSoundUrls } from '@pkgs/sounds-shared-ts/chess-sound-urls';
import { CHESS_HARNESS_SLICE } from './chess-harness-slice';
import { CHESS_PLAYABLE } from './chess-playable';
import { readChessRecord } from './chess-record-reading';
import { LICHESS_FILE_FIXTURES } from './lichess-file-fixtures';

export const CHESS_HARNESS_GAME: TurnHarnessGame = assertHarnessGame({
  ...CHESS_PLAYABLE,
  client: chessGameClient,
  slice: CHESS_HARNESS_SLICE,
  readRecord: readChessRecord,
  puzzleFile: LICHESS_FILE_FIXTURES,
  puzzleSounds: {
    [chessSoundUrls.move]: 'move',
    [chessSoundUrls.capture]: 'move',
    [chessSoundUrls.check]: 'move',
    [chessSoundUrls.castle]: 'move',
    [chessSoundUrls.illegal]: 'wrong move',
    [chessSoundUrls.gameEnd]: 'end',
    [chessSoundUrls.puzzleCorrectMove]: 'correct move',
    [chessSoundUrls.puzzleCheckmate]: 'solved',
    [chessSoundUrls.promote]: 'rating',
    [chessSoundUrls.puzzleEloCompleteLoss]: 'rating',
  },
});
