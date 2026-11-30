import { defineSub } from '@libs/sub-shared-ts/manifest';
import { myLiveWatches, OBSERVATORY_TOPIC_MAP } from './live-watch-query';
import { OBSERVATORY_TABLES } from './tables';

export const OBSERVATORY_SUB = defineSub({
  name: 'observatory',
  tables: OBSERVATORY_TABLES,
  topicMap: OBSERVATORY_TOPIC_MAP,
  queries: [myLiveWatches],
  sessionQueries: ['myLiveWatches'],
  mutations: async () => [],
});
