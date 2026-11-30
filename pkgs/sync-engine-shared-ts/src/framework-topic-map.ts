import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { SYNC_ENGINE_WRITE_REJECTIONS } from './tables';
import type { TopicMap } from './topic-map';
import { defineTopicMap } from './topic-map';

export const FRAMEWORK_TOPIC_MAP = defineTopicMap({
  [SYNC_ENGINE_WRITE_REJECTIONS]: {
    topics(_row, ctx) {
      return [`user:${ctx.actorId}` as Topic];
    },
  },
});

export function withFrameworkTopicMap(map?: TopicMap): TopicMap | undefined {
  if (map === undefined) return FRAMEWORK_TOPIC_MAP;
  return { ...FRAMEWORK_TOPIC_MAP, ...map };
}
