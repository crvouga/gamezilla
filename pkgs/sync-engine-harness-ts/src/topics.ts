import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';

export const NOTES_ALL_TOPIC: Topic = 'user:notes-all';

export function userTopic(actorId: string): Topic {
  return `user:${actorId}`;
}

export function roomTopic(spaceId: string): Topic {
  return `room:${spaceId}`;
}
