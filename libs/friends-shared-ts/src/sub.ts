import { defineSub } from '@libs/sub-shared-ts/manifest';
import { FRIENDS_PRIVACY } from './account-privacy';
import { FRIENDS_MUTATIONS } from './mutations';
import { FRIENDS_QUERIES } from './queries';
import { FRIENDS_TABLES } from './tables';
import { FRIENDS_FOREIGN_TOPICS, FRIENDS_TOPIC_MAP } from './topic-map';

export const FRIENDS_SUB = defineSub({
  name: 'friends',
  accountPrivacy: FRIENDS_PRIVACY,
  tables: FRIENDS_TABLES,
  topicMap: FRIENDS_TOPIC_MAP,
  foreignTopics: FRIENDS_FOREIGN_TOPICS,
  readsForeign: ['profile', 'profile_privacy_settings'],
  sessionQueries: ['friendships', 'friendRequests', 'userBlocks'],
  queries: FRIENDS_QUERIES,
  mutations: async () => FRIENDS_MUTATIONS,
});
