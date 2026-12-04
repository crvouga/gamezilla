import type { AttributeState } from '@pkgs/attribute-shared-ts/attribute';
import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';

const spacesNs = createAttrNamespace('spaces');

function readStringArray(v: unknown): readonly string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === 'string');
}

export const SpaceAuthClaimAttr = {
  memberOfSpaceIds: spacesNs.array('member-of-space-ids', readStringArray),
} as const;

export function memberOfSpaceIdsFromContext(
  ctx: Readonly<Record<string, unknown>>
): readonly string[] {
  const state: AttributeState = ctx;
  return SpaceAuthClaimAttr.memberOfSpaceIds.from(state);
}
