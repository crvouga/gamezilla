import { expect, test } from 'bun:test';
import { deriveScopeRowTopics } from '@pkgs/sync-engine-client-ts/attach-push-held-rows';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import { defineTopicMap } from '@pkgs/sync-engine-shared-ts/topic-map';
import { rowDatabase } from './row-database';

const topicMap = defineTopicMap({
  spaces: {
    topics: () => [],
    subscribeTopics: () => [],
  },
  spaces_users: {
    topics: () => [],
    subscribeTopics: (row, _ctx, held) =>
      (held['spaces'] ?? []).some(
        (space) => space['id'] === row['space_id'] && space['ended_at'] != null
      )
        ? []
        : [`room:${String(row['space_id'])}`],
  },
});

// regression: mqtt-ended-space-rooms-never-granted
test('a membership consults the held rows of other subscription tables', async () => {
  const queryRegistry: QueryRegistry = {
    mySpaceUsers: {
      storage: 'entities',
      authority: 'server',
      name: 'mySpaceUsers',
      hydrates: ['spaces_users'],
      run: async () => ({}),
    },
  };
  const topics = await deriveScopeRowTopics({
    db: await rowDatabase({
      spaces: [
        { id: 'live', ended_at: null, deleted_at: null },
        { id: 'over', ended_at: '2026-10-19T00:00:00.000Z', deleted_at: null },
      ],
      spaces_users: [
        { id: 'm1', space_id: 'live', user_id: 'me', deleted_at: null },
        { id: 'm2', space_id: 'over', user_id: 'me', deleted_at: null },
      ],
    }),
    queryRegistry,
    topicMap,
    defaultEntryChannel: undefined,
    channelsCtx: { actorId: 'me' },
    active: [{ scope: 'mySpaceUsers', name: 'mySpaceUsers', params: {} }],
  });
  expect(topics.get('mySpaceUsers')).toEqual(['room:live']);
});
