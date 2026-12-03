import { defineSub } from '@libs/sub-shared-ts/manifest';
import { AUTH_PRIVACY } from './account-privacy';
import { AUTH_MUTATIONS } from './mutations';
import { AUTH_QUERIES } from './queries';
import { AUTH_TABLES } from './tables';
import { AUTH_TOPIC_MAP } from './topic-map';

export const AUTH_SUB = defineSub({
  name: 'auth',
  accountPrivacy: AUTH_PRIVACY,
  tables: AUTH_TABLES,
  topicMap: AUTH_TOPIC_MAP,
  sessionQueries: [
    'ownUser',
    'ownDevices',
    'ownAccountDevices',
    'ownExternalAccounts',
  ],
  queries: AUTH_QUERIES,
  mutations: async () => AUTH_MUTATIONS,
});
