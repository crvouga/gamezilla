import {
  type GameTableStory,
  renderGameTable,
} from '@libs/game-session-client-ts/game-frame-table.example';
import { decodePosition } from '@libs/word-tiles-shared-ts/word-tiles-position';
import { seatSides } from '@libs/word-tiles-shared-ts/word-tiles-ruleset';
import type { GameFrameBoardProps } from '@pkgs/turn-game-shared-ts/game-frame';
import {
  createWordTilesSession,
  type WordTilesBoardViewProps,
} from './word-tiles-board-view';
import { wordTilesFrame } from './word-tiles-frame';
import { wordTilesGameClient } from './word-tiles-game-client';

export function renderWordTilesTable(
  args: WordTilesBoardViewProps & { readonly moves?: readonly string[] },
  context: {
    readonly parameters: Readonly<Record<string, unknown>> & {
      readonly table?: GameTableStory;
    };
  }
) {
  const seats = decodePosition(args.position)?.seats ?? 2;
  const presentation = {
    ...wordTilesGameClient.presentation,
    frame: {
      ...wordTilesFrame(seats),
      createBoard: (board: GameFrameBoardProps) =>
        createWordTilesSession(board, {
          lexicon: {
            state: () => args.lexicon,
            retry: () => args.onRetryLexicon(),
          },
          random: () => args.random(),
        }),
    },
  };
  return renderGameTable(presentation, seatSides(seats), args, {
    parameters: {
      ...context.parameters,
      table: {
        ...context.parameters.table,
        get turn() {
          const table = decodePosition(args.position);
          return table === null ? null : seatSides(seats)[table.turn];
        },
        get moves() {
          return args.moves ?? context.parameters.table?.moves;
        },
      },
    },
  });
}
