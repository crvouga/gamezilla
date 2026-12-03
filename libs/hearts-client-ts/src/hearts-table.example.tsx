import {
  type GameTableStory,
  renderGameTable,
} from '@libs/game-session-client-ts/game-frame-table.example';
import { cardLabel } from '@libs/hearts-shared-ts/hearts-cards';
import { decodeHearts } from '@libs/hearts-shared-ts/hearts-position';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import { GAME_SIDES } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import { merge } from 'solid-js';
import { heartsPresentation } from './hearts-presentation';

export function heartsMoves(position: string): readonly string[] {
  return decodeHearts(position)?.plays.map(cardLabel) ?? [];
}

export function heartsTableStory(
  table: GameTableStory,
  position: () => string
): GameTableStory {
  return merge({ seatedMoves: false }, table, {
    get moves() {
      return table.moves ?? heartsMoves(position());
    },
  });
}

export function renderHeartsTable(
  args: GameBoardProps,
  context: Parameters<typeof renderGameTable>[3]
): JSX.Element {
  const shown = heartsTableStory(
    context.parameters['table'] ?? {},
    () => args.position
  );
  return renderGameTable(heartsPresentation, GAME_SIDES, args, {
    ...context,
    parameters: {
      ...context.parameters,
      table: shown,
    },
  });
}
