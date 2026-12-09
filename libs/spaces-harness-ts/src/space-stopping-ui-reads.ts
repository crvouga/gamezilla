import type { ProductHarness } from '@libs/harness-ts/harness';
import { visible } from '@libs/harness-ts/observations';
import { Handles } from '@libs/test-ids-shared-ts/handles';

export function stopOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return visible(s, actorId, [Handles.spaceStop]);
}
