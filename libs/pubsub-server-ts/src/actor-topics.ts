import { clientConfigTopic } from '@libs/app-config-shared-ts/sync-topics';
import { userTopic } from '@libs/sub-shared-ts/sync';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';

export function pubsubTopicsForActor(
  actorId: string,
  featureTopics: readonly Topic[]
): Topic[] {
  return [userTopic(actorId), clientConfigTopic(), ...featureTopics];
}
