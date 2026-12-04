import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import type {
  MutationDb,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import { friendsActor } from './friends-actor';
import {
  FRIEND_REQUEST_RESEND_COOLDOWN_MS,
  FRIENDS_ALREADY_FRIENDS,
  FRIENDS_BLOCKED,
  FRIENDS_COOLDOWN,
  FRIENDS_REQUEST_EXISTS,
  FRIENDS_SELF,
} from './friends-mutation-codes';
import { FriendRequestSent } from './friends-outbox-messages';
import { FriendshipRepository } from './friendship-repository';

type FriendRequestRow = {
  readonly id: string;
  readonly from_user_id: string;
  readonly to_user_id: string;
  readonly status: string;
  readonly responded_at: string | null;
};

async function otherUserId(
  tx: MutationDb,
  env: MutationEnv,
  userId: string,
  action: string
): Promise<string> {
  const currentActorId = await friendsActor(tx, env);
  if (currentActorId === userId) {
    throw new MutationError(FRIENDS_SELF, `Cannot ${action} yourself.`);
  }
  return currentActorId;
}

function resendCooldownActive(respondedAt: string, now: Date): boolean {
  const respondedMs = Date.parse(respondedAt);
  if (!Number.isFinite(respondedMs)) return false;
  return now.getTime() - respondedMs < FRIEND_REQUEST_RESEND_COOLDOWN_MS;
}

async function blockedEitherDirection(
  tx: MutationDb,
  userA: string,
  userB: string
): Promise<boolean> {
  const rows = await tx.query(sql<{ readonly id: string }>`
    SELECT id FROM friends_blocks
    WHERE deleted_at IS NULL
      AND (
        (blocker_id = ${userA} AND blocked_id = ${userB})
        OR (blocker_id = ${userB} AND blocked_id = ${userA})
      )
    LIMIT 1
  `);
  return rows.length > 0;
}

async function hasPendingRequest(
  tx: MutationDb,
  fromUserId: string,
  toUserId: string
): Promise<boolean> {
  const rows = await tx.query(sql<{ readonly id: string }>`
    SELECT id FROM friends_requests
    WHERE from_user_id = ${fromUserId}
      AND to_user_id = ${toUserId}
      AND status = 'pending'
      AND deleted_at IS NULL
    LIMIT 1
  `);
  return rows.length > 0;
}

async function latestDeclinedRequest(
  tx: MutationDb,
  fromUserId: string,
  toUserId: string
): Promise<FriendRequestRow | undefined> {
  const rows = await tx.query(sql<FriendRequestRow>`
    SELECT id, from_user_id, to_user_id, status, responded_at
    FROM friends_requests
    WHERE from_user_id = ${fromUserId}
      AND to_user_id = ${toUserId}
      AND status = 'declined'
    ORDER BY updated_at DESC LIMIT 1
  `);
  return rows[0];
}

async function checkFriendRequestPrivacy(
  tx: MutationDb,
  fromUserId: string,
  toUserId: string
): Promise<void> {
  let policy = 'everyone';
  try {
    const rows = await tx.query(sql<{
      readonly friend_requests_policy: string | null;
    }>`
      SELECT friend_requests_policy FROM profile_privacy_settings
      WHERE owner_id = ${toUserId} AND deleted_at IS NULL LIMIT 1
    `);
    policy = rows[0]?.friend_requests_policy ?? 'everyone';
  } catch (err) {
    if (String(err).includes('no such table')) return;
    throw err;
  }
  if (policy === 'nobody') {
    throw new MutationError(
      'FRIENDS_REQUESTS_DISABLED',
      'This person is not accepting friend requests.'
    );
  }
  if (policy === 'friends_of_friends') {
    const mutual = await tx.query(sql<{ readonly cnt: number | string }>`
      SELECT COUNT(*) AS cnt
      FROM (
        SELECT CASE WHEN user_low = ${fromUserId} THEN user_high ELSE user_low END AS fid
        FROM friends_friendships
        WHERE (user_low = ${fromUserId} OR user_high = ${fromUserId}) AND deleted_at IS NULL
      ) AS f1
      INNER JOIN (
        SELECT CASE WHEN user_low = ${toUserId} THEN user_high ELSE user_low END AS fid
        FROM friends_friendships
        WHERE (user_low = ${toUserId} OR user_high = ${toUserId}) AND deleted_at IS NULL
      ) AS f2 ON f1.fid = f2.fid
    `);
    if (Number(mutual[0]?.cnt ?? 0) === 0) {
      throw new MutationError(
        'FRIENDS_MUTUAL_REQUIRED',
        'Only friends of friends can send a request to this person.'
      );
    }
  }
}

async function validateSendFriendRequest(
  tx: MutationDb,
  fromUserId: string,
  toUserId: string,
  now: Date
): Promise<boolean> {
  if (await blockedEitherDirection(tx, fromUserId, toUserId)) {
    throw new MutationError(FRIENDS_BLOCKED, 'You cannot send this request.');
  }
  await checkFriendRequestPrivacy(tx, fromUserId, toUserId);
  if (await new FriendshipRepository(tx).exists(fromUserId, toUserId)) {
    throw new MutationError(
      FRIENDS_ALREADY_FRIENDS,
      'You are already friends.'
    );
  }
  if (await hasPendingRequest(tx, fromUserId, toUserId)) return false;
  if (await hasPendingRequest(tx, toUserId, fromUserId)) {
    throw new MutationError(
      FRIENDS_REQUEST_EXISTS,
      'A request already exists.'
    );
  }
  const declined = await latestDeclinedRequest(tx, fromUserId, toUserId);
  if (
    declined?.responded_at !== null &&
    declined?.responded_at !== undefined &&
    resendCooldownActive(declined.responded_at, now)
  ) {
    throw new MutationError(
      FRIENDS_COOLDOWN,
      'Please wait before trying again.'
    );
  }
  return true;
}

export const sendFriendRequestMutation = defineMutation({
  name: 'sendFriendRequest',
  pendingUx: 'local',
  args: z.object({
    requestId: z.string().min(1),
    toUserId: z.string().min(1),
    message: z.string().nullable().optional(),
  }),
  async run({ tx, env }, { requestId, toUserId, message }) {
    const fromUserId = await otherUserId(
      tx,
      env,
      toUserId,
      'send a friend request to'
    );
    const nowDate = env.now();
    if (!(await validateSendFriendRequest(tx, fromUserId, toUserId, nowDate))) {
      return;
    }
    const now = nowDate.toISOString();
    await tx.run(sql`
      INSERT INTO friends_requests (
        id, from_user_id, to_user_id, status, message, created_at, updated_at
      ) VALUES (
        ${requestId}, ${fromUserId}, ${toUserId}, 'pending',
        ${message?.slice(0, 200) ?? null}, ${now}, ${now}
      )
      ON CONFLICT (id) DO NOTHING
    `);
    await new Outbox({ tx, env }).send({
      id: `friends.outbox/request-sent:${requestId}`,
      message: FriendRequestSent({
        requestId,
        fromUserId,
        toUserId,
      }),
    });
  },
});
