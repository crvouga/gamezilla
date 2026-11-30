import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';

export function roomTopic(spaceId: string): Topic {
  return `room:${spaceId}`;
}

export function spaceRoomTopic(spaceId: string): string {
  return `space:${spaceId}`;
}
