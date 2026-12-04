import { defineSub } from '@libs/sub-shared-ts/manifest';
import { PROFILE_MUTATIONS } from './mutations';
import { PROFILE_PRIVACY } from './profile-privacy';
import { PROFILE_QUERIES } from './queries';
import { PROFILE_TABLES } from './tables';
import { PROFILE_TOPIC_MAP } from './topic-map';

export const PROFILE_SUB = defineSub({
  name: 'profile',
  accountPrivacy: PROFILE_PRIVACY,
  tables: PROFILE_TABLES,
  topicMap: PROFILE_TOPIC_MAP,
  sessionQueries: ['ownProfile', 'ownProfileDetails', 'ownPrivacySettings'],
  queries: PROFILE_QUERIES,
  mutations: async () => PROFILE_MUTATIONS,
});
