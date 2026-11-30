import { clientConfigTopic } from '@libs/app-config-shared-ts/sync-topics';
import { userTopic } from '@libs/sub-shared-ts/sync';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';

/**
 * What every actor may hear whatever the app was composed from: their own
 * rows and the runtime config. Anything else — a room, a channel — is a
 * sub's to grant, and arrives as `featureTopics`.
 */
export function pubsubTopicsForActor(
  actorId: string,
  featureTopics: readonly Topic[]
): Topic[] {
  return [userTopic(actorId), clientConfigTopic(), ...featureTopics];
}
