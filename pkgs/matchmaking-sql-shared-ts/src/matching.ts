import type { AttributeState } from '@pkgs/attribute-shared-ts/attribute';
import type { RadiusOptions } from '@pkgs/matchmaking-root-shared-ts/types';
import { DEFAULT_RADIUS_OPTIONS } from '@pkgs/matchmaking-root-shared-ts/types';
export function resolveGlobalRadius(
  radius: RadiusOptions | undefined
): RadiusOptions {
  return radius ?? DEFAULT_RADIUS_OPTIONS;
}

function attributeValue(data: AttributeState, key: string): unknown {
  const attributes: Readonly<Record<string, unknown>> = data;
  return attributes[key];
}

export function primaryRating(
  data: AttributeState,
  primaryNumericKey: string | undefined
): number {
  if (primaryNumericKey === undefined) return 0;
  const v = attributeValue(data, primaryNumericKey);
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

export function primaryBucket(rating: number, bucketWidth: number): number {
  return Math.floor(rating / Math.max(bucketWidth, 1));
}

export const GLOBAL_PARTITION_SIGNATURE = '\x1e';

export function partitionSignatureFor(
  data: AttributeState,
  partitionKeys: readonly string[]
): string {
  if (partitionKeys.length === 0) return GLOBAL_PARTITION_SIGNATURE;
  return JSON.stringify(
    partitionKeys.map((key) => attributeValue(data, key) ?? null)
  );
}
