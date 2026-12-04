export const SPACE_VISIBILITIES = ['public', 'private'] as const;

export type SpaceVisibility = (typeof SPACE_VISIBILITIES)[number];

const SPACE_VISIBILITY_VALUES: readonly unknown[] = SPACE_VISIBILITIES;

export function isSpaceVisibility(value: unknown): value is SpaceVisibility {
  return typeof value === 'string' && SPACE_VISIBILITY_VALUES.includes(value);
}

export function parseSpaceVisibility(
  value: unknown,
  fallback: SpaceVisibility = 'private'
): SpaceVisibility {
  return isSpaceVisibility(value) ? value : fallback;
}
