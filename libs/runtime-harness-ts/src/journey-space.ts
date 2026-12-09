import { hostSpace, stopActiveSpace } from './journey-gestures';
import type { JourneyWorld } from './journey-types';

const HOSTED_SPACE = 'hosted-space';

export async function hostDeferringStop(w: JourneyWorld): Promise<void> {
  w.journey.defer(HOSTED_SPACE, stopActiveSpace);
  await w.journey.act('hostSpace', hostSpace);
}

export async function stopHostedSpace(w: JourneyWorld): Promise<void> {
  await w.journey.act('stopActiveSpace', stopActiveSpace);
  w.journey.settle(HOSTED_SPACE);
}
