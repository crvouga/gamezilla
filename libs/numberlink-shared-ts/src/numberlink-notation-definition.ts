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
  bridge: 'bridges',
  cover: 'endpoint-only coverage',
  item: 'items to collect',
  players: 'more than one player',
  teleport: 'teleporters',
  unknown: 'a rule',
};

export function definitionOfNotation(
  notation: NumberlinkNotation
): Validation<NumberlinkDefinition> {
  const unplayable = notation.records.find((record) => record.kind !== 'cover');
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
      records:
        definition.coverage === 'pairs'
          ? [{ kind: 'cover', value: 'pairs' }]
          : [],
    },
  };
}
