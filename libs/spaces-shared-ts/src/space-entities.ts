import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';

function readNonEmptyStringOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function readTrimmedNullableString(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

const spaceNs = createAttrNamespace('space');
export const SPACE_ENTITY_TYPE = spaceNs.prefix;

function readVisibility(v: unknown): string {
  return typeof v === 'string' && v.length > 0 ? v : 'private';
}

export const SpaceAttr = {
  title: spaceNs.textOrNull('title', readNonEmptyStringOrNull),
  hostId: spaceNs.textOrNull('host-id', readNonEmptyStringOrNull).indexed(),
  createdAt: spaceNs
    .timestampOrNull('created-at', readTrimmedNullableString)
    .indexed({ sortable: true }),
  stoppedAt: spaceNs
    .timestampOrNull('stopped-at', readTrimmedNullableString)
    .indexed(),
  /** Legacy name of `stoppedAt`: still written, so older clients keep reading it. */
  endedAt: spaceNs
    .timestampOrNull('ended-at', readTrimmedNullableString)
    .indexed(),
  visibility: spaceNs.text('visibility', readVisibility).indexed(),
  hostAccountId: spaceNs
    .textOrNull('host-account-id', readNonEmptyStringOrNull)
    .indexed(),
  hostMemberId: spaceNs
    .textOrNull('host-member-id', readNonEmptyStringOrNull)
    .indexed(),
} as const;

export const spaceUserNs = createAttrNamespace('space', 'user');

export const SPACE_USER_ENTITY_TYPE = spaceUserNs.prefix;

function readString(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

export const SpaceUserAttr = {
  spaceId: spaceUserNs.text('space-id', readString).indexed(),
  userId: spaceUserNs.text('user-id', readString).indexed(),
  createdAt: spaceUserNs
    .timestampOrNull('created-at', readTrimmedNullableString)
    .indexed({ sortable: true }),
  createdByAccountId: spaceUserNs.text('created-by-account-id', readString),
} as const;
