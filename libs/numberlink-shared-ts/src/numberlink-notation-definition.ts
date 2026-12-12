import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type NotationPair,
  type NumberlinkNotation,
  PAIR_LETTERS,
} from './numberlink-notation';
import type { NumberlinkRecord } from './numberlink-notation-records';
import {
  type Cell,
  type NumberlinkDefinition,
  PAIR_COLORS,
  type Validation,
} from './numberlink-types';

const MECHANICS: Readonly<Record<NumberlinkRecord['kind'], string>> = {
  hex: 'hexagons',
  holes: 'holes',
  walls: 'walls',
  bridge: 'bridges',
  cover: 'endpoint-only coverage',
  item: 'items to collect',
  players: 'more than one player',
  teleport: 'teleporters',
  unknown: 'a rule',
};

function terrainOf(records: readonly NumberlinkRecord[]) {
  const terrain: Partial<NumberlinkDefinition> = {};
  for (const record of records) {
    if (record.kind === 'hex') Object.assign(terrain, { hex: true });
    if (record.kind === 'holes')
      Object.assign(terrain, { holes: record.cells });
    if (record.kind === 'bridge')
      Object.assign(terrain, { bridges: record.cells });
    if (record.kind === 'teleport')
      Object.assign(terrain, { portals: record.links });
    if (record.kind === 'walls')
      Object.assign(terrain, { walls: record.links });
  }
  return terrain;
}

function terrainRecords(board: NumberlinkDefinition): NumberlinkRecord[] {
  const records: NumberlinkRecord[] = [];
  if (board.bridges?.length)
    records.push({ kind: 'bridge', cells: board.bridges });
  if (board.coverage === 'pairs')
    records.push({ kind: 'cover', value: 'pairs' });
  if (board.hex) records.push({ kind: 'hex' });
  if (board.holes?.length) records.push({ kind: 'holes', cells: board.holes });
  if (board.portals?.length)
    records.push({ kind: 'teleport', links: board.portals });
  if (board.walls?.length) records.push({ kind: 'walls', links: board.walls });
  return records;
}

export function definitionOfNotation(
  notation: NumberlinkNotation
): Validation<NumberlinkDefinition> {
  const unplayable = notation.records.find(
    (record) =>
      record.kind === 'item' ||
      record.kind === 'players' ||
      record.kind === 'unknown'
  );
  if (unplayable !== undefined)
    return {
      valid: false,
      issues: [
        {
          code: 'unsupported_mechanic',
          message: `This puzzle uses ${MECHANICS[unplayable.kind]}${unplayable.kind === 'unknown' ? ` (${unplayable.tag})` : ''}, which this version of Numberlink cannot play. Update the app or choose another puzzle.`,
        },
      ],
    };
  return {
    valid: true,
    value: {
      format: 1,
      ...terrainOf(notation.records),
      width: notation.width,
      height: notation.height,
      coverage: notation.records.some((record) => record.kind === 'cover')
        ? 'pairs'
        : 'all',
      pairs: notation.pairs.map((pair, index) => ({
        id: pair.letter,
        label: String(index + 1),
        color: present(
          PAIR_COLORS[index % PAIR_COLORS.length],
          'PAIR_COLORS[index % PAIR_COLORS.length]'
        ),
        endpoints: [pair.endpoints[0], pair.endpoints[1]],
      })),
    },
  };
}

function readingOrder(a: Cell, b: Cell): number {
  return a.y - b.y || a.x - b.x;
}

export function notationOfDefinition(
  definition: NumberlinkDefinition
): Validation<NumberlinkNotation> {
  if (definition.pairs.length > PAIR_LETTERS.length)
    return {
      valid: false,
      issues: [
        {
          code: 'notation_pairs',
          message: `Notation names at most ${PAIR_LETTERS.length} pairs.`,
        },
      ],
    };
  const pairs: NotationPair[] = definition.pairs
    .map((pair) => [...pair.endpoints].sort(readingOrder))
    .sort((a, b) => readingOrder(present(a[0], 'a[0]'), present(b[0], 'b[0]')))
    .map((ends, index) => ({
      letter: present(PAIR_LETTERS[index], 'PAIR_LETTERS[index]'),
      endpoints: [present(ends[0], 'ends[0]'), present(ends[1], 'ends[1]')],
    }));
  return {
    valid: true,
    value: {
      width: definition.width,
      height: definition.height,
      pairs,
      records: terrainRecords(definition),
    },
  };
}
