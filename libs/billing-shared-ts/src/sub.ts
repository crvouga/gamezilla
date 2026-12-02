import { defineSub } from '@libs/sub-shared-ts/manifest';
import { BILLING_PRIVACY } from './account-privacy';
import { BILLING_OPERATIONS } from './billing-operations';
import { BILLING_QUERIES } from './queries';
import { BILLING_TABLES } from './tables';
import { BILLING_TOPIC_MAP } from './topic-map';

export const BILLING_SUB = defineSub({
  name: 'billing',
  accountPrivacy: BILLING_PRIVACY,
  tables: BILLING_TABLES,
  topicMap: BILLING_TOPIC_MAP,
  sessionQueries: ['mySubscription', 'myCancellationFeedback'],
  queries: BILLING_QUERIES,
  mutations: async () => [
    (await import('./share-cancellation-feedback-mutation'))
      .shareCancellationFeedbackMutation,
    ...BILLING_OPERATIONS,
  ],
});
