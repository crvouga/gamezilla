import { defineSub } from '@libs/sub-shared-ts/manifest';
import { CLIENT_CONFIG_QUERIES } from './client-config-query';
import { CLIENT_CONFIG_TABLES } from './tables';
import { CLIENT_CONFIG_TOPIC_MAP } from './topic-map';

export const CLIENT_CONFIG_SUB = defineSub({
  name: 'client-config',
  tables: CLIENT_CONFIG_TABLES,
  topicMap: CLIENT_CONFIG_TOPIC_MAP,
  sessionQueries: ['clientConfig'],
  queries: CLIENT_CONFIG_QUERIES,
  mutations: () => Promise.resolve([]),
});
