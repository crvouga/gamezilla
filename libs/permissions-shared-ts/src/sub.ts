import { defineSub } from '@libs/sub-shared-ts/manifest';
import { PERMISSIONS_PRIVACY } from './account-privacy';
import { PERMISSIONS_MUTATIONS } from './mutations';
import { PERMISSIONS_QUERIES } from './queries';
import { PERMISSIONS_TABLES } from './tables';
import { PERMISSIONS_TOPIC_MAP } from './topic-map';

export const PERMISSIONS_SUB = defineSub({
  name: 'permissions',
  accountPrivacy: PERMISSIONS_PRIVACY,
  tables: PERMISSIONS_TABLES,
  topicMap: PERMISSIONS_TOPIC_MAP,
  sessionQueries: ['permissionQuotaLedger'],
  queries: PERMISSIONS_QUERIES,
  mutations: async () => PERMISSIONS_MUTATIONS,
});
