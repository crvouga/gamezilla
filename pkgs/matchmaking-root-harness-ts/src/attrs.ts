import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';
import type { MatchmakingSchema } from '@pkgs/matchmaking-root-shared-ts/schema';
import type { DistanceFormula } from '@pkgs/matchmaking-root-shared-ts/types';

export const exampleNs = createAttrNamespace('example');

export const RatingAttr = exampleNs.number('rating', (v): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new Error('example/rating must be a finite number');
  }
  return v;
});

export const NameAttr = exampleNs.text('name', (v): string =>
  typeof v === 'string' ? v : ''
);

export const RegionAttr = exampleNs.textOrNull('region', (v): string | null =>
  typeof v === 'string' ? v : null
);

export const ModeAttr = exampleNs.textOrNull('mode', (v): string | null =>
  typeof v === 'string' ? v : null
);

export function ratingWithin(points: number): DistanceFormula {
  if (points === -1) return { numeric: [{ tag: RatingAttr, weight: 1 }] };
  return {
    numeric: [{ tag: RatingAttr, weight: 1 }],
    radius: {
      baseRadius: points,
      radiusGrowthPerSecond: 0,
      maxRadius: points,
    },
  };
}

export type ExamplePartition = 'region' | 'mode';

const PARTITION_KEYS: Readonly<Record<ExamplePartition, string>> = {
  region: 'example/region',
  mode: 'example/mode',
};

export function exampleAppSchema(
  opts: { readonly partitionBy?: ExamplePartition } = {}
): MatchmakingSchema {
  return opts.partitionBy === undefined
    ? {}
    : { partitionKeys: [PARTITION_KEYS[opts.partitionBy]] };
}
