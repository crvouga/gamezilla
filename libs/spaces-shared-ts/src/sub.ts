import { defineSub } from '@libs/sub-shared-ts/manifest';
import { SPACES_PRIVACY } from './account-privacy';
import { SPACE_MUTATIONS } from './mutations';
import { SPACE_QUERIES } from './queries';
import { SPACES_TABLES } from './tables';
import { SPACES_FOREIGN_TOPICS, SPACES_TOPIC_MAP } from './topic-map';

export const SPACES_SUB = defineSub({
  name: 'spaces',
  accountPrivacy: SPACES_PRIVACY,
  tables: SPACES_TABLES,
  topicMap: SPACES_TOPIC_MAP,
  foreignTopics: SPACES_FOREIGN_TOPICS,
  sessionQueries: ['openSpaceSessions', 'mySpaces', 'mySpaceUsers'],
  queries: SPACE_QUERIES,
  mutations: async () => SPACE_MUTATIONS,
});
