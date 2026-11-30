/**
 * A game the platform knows nothing about, with a catalogue file: take one
 * or two stones from a pile. Positions are `pile:<stones>:<side>`; its file
 * is `Id,Position,Line,Rating,Source` and a line naming `bad` is broken.
 */

import type {
  PuzzleCatalogueSource,
  PuzzlesCapability,
} from '@pkgs/turn-game-shared-ts/game-puzzles';
import {
  createTurnGames,
  type GameRules,
} from '@pkgs/turn-game-shared-ts/game-rules';

const SHAPE = /^pile:\d+:(white|black)$/;

const rules: GameRules = {
  id: 'pile',
  recognizes: (position) => SHAPE.test(position),
  initial: () => 'pile:9:white',
  play: () => null,
  replay: () => 'pile:9:white',
  legal: () => ['take1', 'take2'],
  canWin: () => true,
  moves: () => [],
};

export const PILE_HEADER = 'Id,Position,Line,Rating,Source';

export const pileSource: PuzzleCatalogueSource = {
  key: 'pile-file',
  name: 'pile file',
  acceptsHeader: (columns) => columns.join(',') === PILE_HEADER,
  read(record) {
    const line = (record['Line'] ?? '').split(' ').filter(Boolean);
    const rating = Number(record['Rating']);
    if (line.length === 0 || !Number.isFinite(rating)) return null;
    return {
      record: {
        id: `pile/${record['Id'] ?? ''}`,
        position: record['Position'] ?? '',
        line,
        rating,
        ratingDeviation: 80,
        popularity: 90,
        plays: 10,
        themes: ['endgame'],
      },
      url: record['Source'] || null,
      tags: [],
    };
  },
};

const puzzles: PuzzlesCapability = {
  namespace: 'pile/',
  content: {
    validate: (record) =>
      record.line.includes('bad')
        ? { ok: false, reason: 'badMove', detail: 'the line names bad' }
        : { ok: true },
  },
  marks: (_position, action) => ({ from: null, to: action }),
  isCell: (cell) => cell.length > 0,
  source: pileSource,
};

export const PILE_GAMES = createTurnGames([
  { rules, capabilities: { puzzles } },
]);

export const PILE_OFFER = { namespace: 'pile/', source: pileSource } as const;

/** A part of the pile file holding `rows`. */
export function pileCsv(...rows: readonly string[]): string {
  return `${PILE_HEADER}\n${rows.join('\n')}\n`;
}
