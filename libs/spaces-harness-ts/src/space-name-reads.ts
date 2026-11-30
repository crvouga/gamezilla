import type { ProductHarness } from '@libs/harness-ts/harness';

import { spaceNameShown } from './spaces-ui-reads';

export async function spaceNamedAfterShown(
  s: ProductHarness,
  actorId: string,
  hostName: string
): Promise<boolean> {
  return (await spaceNameShown(s, actorId)) === `${hostName}’s space`;
}
