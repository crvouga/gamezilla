import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { acceptFriendRequestMutation } from '@libs/friends-shared-ts/accept-friend-request-mutation';
import { cancelFriendRequestMutation } from '@libs/friends-shared-ts/cancel-friend-request-mutation';
import { declineFriendRequestMutation } from '@libs/friends-shared-ts/decline-friend-request-mutation';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import { scopedApplicationLayer } from '@libs/permissions-harness-ts/application';
import type { FriendRequestScope } from '@libs/permissions-shared-ts/access-scope';
import type { CaseInput } from '@libs/permissions-shared-ts/people';
import {
  capabilityOf,
  identityFor,
  personOf,
} from '@libs/permissions-shared-ts/people';
import type {
  ServerCase,
  ServerOperation,
} from '@libs/permissions-shared-ts/server';
import {
  allOperations,
  replayOperation,
  serverEnforcementLayer,
} from '@libs/permissions-shared-ts/server';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import sql from '@pkgs/sql-root-shared-ts/sql';

const REQUEST_ID = 'decision-request';

const SEEDED_AT = '2026-09-19T08:00:00.000Z';

function requestOf(input: CaseInput): FriendRequestScope {
  const me = identityFor(personOf(input)).actorId;
  const part = input['their part in the request'];
  if (part === 'sent it') return { fromUserId: me, toUserId: 'friend-to-be' };
  if (part === 'received it') return { fromUserId: 'asker', toUserId: me };
  return { fromUserId: 'asker', toUserId: 'friend-to-be' };
}

async function seedRequest(c: ServerCase): Promise<void> {
  const request = requestOf(c.input);
  await c.db.run(sql`
    INSERT INTO friends_requests (
      id, from_user_id, to_user_id, status, message, responded_at,
      created_at, updated_at, deleted_at
    ) VALUES (
      ${REQUEST_ID}, ${request.fromUserId}, ${request.toUserId}, ${'pending'},
      ${null}, ${null}, ${SEEDED_AT}, ${SEEDED_AT}, ${null}
    )
  `);
}

const args = () => ({ requestId: REQUEST_ID });

const OPERATIONS: Readonly<Record<string, ServerOperation>> = {
  'cancel a friend request': replayOperation(cancelFriendRequestMutation, args),
  'answer a friend request': allOperations([
    replayOperation(acceptFriendRequestMutation, args),
    replayOperation(declineFriendRequestMutation, args),
  ]),
};

bindDecisions({
  spec: 'friend-request-roles',
  layers: {
    'application decision': scopedApplicationLayer((input) => ({
      friendRequest: requestOf(input),
    })),
    'server enforcement': serverEnforcementLayer({
      tables: [...FRIENDS_TABLES, ...BILLING_TABLES, ...OUTBOX_TABLES],
      seed: seedRequest,
      operationFor: (input) => OPERATIONS[capabilityOf(input)] ?? null,
    }),
  },
});
