import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { sendFriendRequestMutation } from '@libs/friends-shared-ts/send-friend-request-mutation';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import {
  personApplicationLayer,
  personTargetOf,
  seedPerson,
} from '@libs/permissions-harness-ts/person-world';
import {
  replayOperation,
  serverEnforcementLayer,
} from '@libs/permissions-shared-ts/server';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';

const sendRequest = replayOperation(sendFriendRequestMutation, (c) => ({
  requestId: 'decision-request',
  toUserId: personTargetOf(c.input),
}));

bindDecisions({
  spec: 'friend-request-reach',
  layers: {
    'application decision': personApplicationLayer(() => 'profile'),
    'server enforcement': serverEnforcementLayer({
      tables: [
        ...FRIENDS_TABLES,
        ...PROFILE_TABLES,
        ...BILLING_TABLES,
        ...OUTBOX_TABLES,
      ],
      seed: (c) => seedPerson(c, 'profile'),
      operationFor: () => sendRequest,
    }),
  },
});
