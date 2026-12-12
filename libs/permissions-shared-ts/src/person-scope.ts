import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type {
  AudienceLevel,
  PersonRelation,
  PersonScope,
  ProfileSection,
} from './access-scope';
import { PROFILE_SECTIONS } from './access-scope';
import type { AccessReader } from './read-access';

type Row = Record<string, unknown>;

const MISSING_RELATION = /no such table|relation "[^"]+" does not exist/;

async function rowsOrEmpty(
  db: AccessReader,
  statement: Sql<Row>
): Promise<readonly Row[]> {
  try {
    return await db.query(statement);
  } catch (error) {
    if (MISSING_RELATION.test(String(error))) return [];
    throw error;
  }
}

function audienceOf(value: unknown): AudienceLevel {
  return value === 'friends' || value === 'nobody' ? value : 'everyone';
}

function friendRequestsOf(
  value: unknown
): NonNullable<PersonScope['friendRequestsFrom']> {
  return value === 'friends_of_friends' || value === 'nobody'
    ? value
    : 'everyone';
}

function flagOf(value: unknown): boolean {
  return value === true || value === 1;
}

function privacyOf(
  row: Row | undefined
): Omit<PersonScope, 'relation' | 'friendInCommon'> {
  const sections: Partial<Record<ProfileSection, AudienceLevel>> = {};
  for (const section of PROFILE_SECTIONS) {
    sections[section] = audienceOf(row?.[`${section}_visibility`]);
  }
  return {
    accountPrivate: flagOf(row?.['account_private']),
    friendRequestsFrom: friendRequestsOf(row?.['friend_requests_policy']),
    spaceInvitesFrom: audienceOf(row?.['space_invites_policy']),
    sections,
  };
}

function pairOf(a: string, b: string): readonly [string, string] {
  return a < b ? [a, b] : [b, a];
}

async function relationOf(
  db: AccessReader,
  viewerId: string,
  targetId: string
): Promise<PersonRelation> {
  if (viewerId === targetId) return 'self';
  const blocks = await rowsOrEmpty(
    db,
    sql<Row>`
      SELECT id FROM friends_blocks
      WHERE deleted_at IS NULL
        AND ((blocker_id = ${viewerId} AND blocked_id = ${targetId})
          OR (blocker_id = ${targetId} AND blocked_id = ${viewerId}))
      LIMIT 1
    `
  );
  if (blocks.length > 0) return 'blocked';
  const [low, high] = pairOf(viewerId, targetId);
  const friendships = await rowsOrEmpty(
    db,
    sql<Row>`
      SELECT id FROM friends_friendships
      WHERE user_low = ${low} AND user_high = ${high} AND deleted_at IS NULL
      LIMIT 1
    `
  );
  return friendships.length > 0 ? 'friend' : 'other';
}

async function hasFriendInCommon(
  db: AccessReader,
  viewerId: string,
  targetId: string
): Promise<boolean> {
  const rows = await rowsOrEmpty(
    db,
    sql<Row>`
      SELECT a.id FROM friends_friendships AS a
      INNER JOIN friends_friendships AS b
        ON (CASE WHEN a.user_low = ${viewerId} THEN a.user_high ELSE a.user_low END)
         = (CASE WHEN b.user_low = ${targetId} THEN b.user_high ELSE b.user_low END)
      WHERE (a.user_low = ${viewerId} OR a.user_high = ${viewerId})
        AND (b.user_low = ${targetId} OR b.user_high = ${targetId})
        AND a.deleted_at IS NULL AND b.deleted_at IS NULL
      LIMIT 1
    `
  );
  return rows.length > 0;
}

export async function readPersonScope(
  db: AccessReader,
  args: { readonly viewerId: string; readonly targetId: string }
): Promise<PersonScope> {
  const [relation, friendInCommon, privacy] = await Promise.all([
    relationOf(db, args.viewerId, args.targetId),
    hasFriendInCommon(db, args.viewerId, args.targetId),
    rowsOrEmpty(
      db,
      sql<Row>`
        SELECT account_private, profile_visibility, activity_visibility,
          friends_visibility, matches_visibility, stats_visibility,
          presence_visibility, friend_requests_policy, space_invites_policy
        FROM profile_privacy_settings
        WHERE owner_id = ${args.targetId} AND deleted_at IS NULL
        LIMIT 1
      `
    ),
  ]);
  return { relation, friendInCommon, ...privacyOf(privacy[0]) };
}
