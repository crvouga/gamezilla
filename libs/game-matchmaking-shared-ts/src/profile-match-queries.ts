import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { z } from 'zod';

const count = z.number().int().min(0);
const ownParams = z.object({ userId: z.string().min(1) });

export const PROFILE_ACTIVITY_LIMIT = 5;
export const PROFILE_BOARD_LIMIT = 25;
export const PROFILE_BOARD_GAMES_LIMIT = 8;

const standing = z.object({
  person: z.string().min(1),
  wins: count,
  games: count,
  rank: z.number().int().min(1),
});

const board = z.object({
  entries: z.array(standing).max(PROFILE_BOARD_LIMIT),
  total: count,
});

const ownerChannel = (params: { readonly userId: string }) => [
  `user:${params.userId}`,
];

const own = {
  params: ownParams,
  sampleParams: { userId: 'player-sample' },
  retention: 'essential',
  prewarm: ({ actorId }: { readonly actorId: string }) =>
    actorId.length > 0 ? { userId: actorId } : null,
  entryChannel: ownerChannel,
} as const;

export const matchRecord = defineQuery({
  name: 'matchRecord',
  ...own,
  result: z.object({ finished: count, won: count, drawn: count }),
});

const activityEntry = z.object({
  id: z.string().min(1),
  gameId: z.string().nullable(),
  result: z.enum(['won', 'lost', 'draw']),
  startedAt: z.string(),
});

export const matchActivity = defineQuery({
  name: 'matchActivity',
  ...own,
  result: z.object({
    recent: z.array(activityEntry).max(PROFILE_ACTIVITY_LIMIT),
  }),
});

export const matchLeaderboard = defineQuery({
  name: 'matchLeaderboard',
  ...own,
  result: z.object({
    overall: board,
    games: z
      .array(board.extend({ id: z.string().min(1) }))
      .max(PROFILE_BOARD_GAMES_LIMIT),
  }),
});

export type MatchStanding = z.infer<typeof standing>;
export type MatchBoard = z.infer<typeof board>;
export type MatchActivityEntry = z.infer<typeof activityEntry>;

export const PROFILE_MATCH_QUERIES = [
  matchRecord,
  matchActivity,
  matchLeaderboard,
] as const;
