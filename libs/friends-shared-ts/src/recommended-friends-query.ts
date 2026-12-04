import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { z } from 'zod';

export const RECOMMENDED_FRIENDS_LIMIT = 12;

export const friendRecommendationReasonSchema = z.object({
  code: z.enum([
    'mutual_friends',
    'played_together',
    'shared_space',
    'nearby',
    'same_city',
    'same_region',
    'same_country',
    'shared_game',
    'shared_interest',
    'same_play_style',
  ]),
  count: z.number().int().min(0).optional(),
  label: z.string().optional(),
});

export type FriendRecommendationReason = z.infer<
  typeof friendRecommendationReasonSchema
>;

export const recommendedFriendSchema = z.object({
  userId: z.string().min(1),
  username: z.string().nullable(),
  displayName: z.string().nullable(),
  avatarConfig: z.unknown().nullable(),
  bio: z.string().nullable(),
  locationLabel: z.string().nullable(),
  distanceKm: z.number().int().min(0).nullable(),
  mutualFriendsCount: z.number().int().min(0),
  score: z.number().int().min(0),
  reasons: z.array(friendRecommendationReasonSchema).max(4),
});

export type RecommendedFriend = z.infer<typeof recommendedFriendSchema>;

export const recommendedFriendsResultSchema = z.object({
  recommendations: z
    .array(recommendedFriendSchema)
    .max(RECOMMENDED_FRIENDS_LIMIT),
});

export const recommendedFriends = defineQuery({
  name: 'recommendedFriends',
  params: z.object({
    limit: z.number().int().min(1).max(RECOMMENDED_FRIENDS_LIMIT).default(8),
  }),
  sampleParams: { limit: 8 },
  entryChannel: false,
  result: recommendedFriendsResultSchema,
});

export type RecommendedFriendsResult = z.infer<
  typeof recommendedFriendsResultSchema
>;
