import { endActiveSpace, hostSpace } from './journey-gestures';
import type { JourneyWorld } from './journey-types';

const HOSTED_SPACE = 'hosted-space';

export async function hostDeferringEnd(w: JourneyWorld): Promise<void> {
  w.journey.defer(HOSTED_SPACE, endActiveSpace);
  await w.journey.act('hostSpace', hostSpace);
}

export async function endHostedSpace(w: JourneyWorld): Promise<void> {
  await w.journey.act('endActiveSpace', endActiveSpace);
  w.journey.settle(HOSTED_SPACE);
}
