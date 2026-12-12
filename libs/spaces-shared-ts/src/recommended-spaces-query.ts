import { userWritten } from '@libs/moderation-shared-ts/user-written';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { z } from 'zod';

export const RECOMMENDED_SPACES_LIMIT = 10;

export const spaceRecommendationReasonSchema = z.enum([
  'friends_inside',
  'hosted_by_friend',
  'nearby_host',
  'active_now',
]);

export type SpaceRecommendationReason = z.infer<
  typeof spaceRecommendationReasonSchema
>;

export const recommendedSpaceSchema = z.object({
  spaceId: z.string().min(1),
  title: userWritten('spaceTitle').nullable(),
  hostId: z.string().min(1),
  hostUsername: userWritten('username').nullable(),
  hostAvatarConfig: z.unknown().nullable(),
  participantCount: z.number().int().min(0),
  friendsInsideCount: z.number().int().min(0),
  hostLocationLabel: userWritten('placeName').nullable(),
  reason: spaceRecommendationReasonSchema,
  score: z.number().int().min(0),
});

export type RecommendedSpace = z.infer<typeof recommendedSpaceSchema>;

export const recommendedSpacesResultSchema = z.object({
  spaces: z.array(recommendedSpaceSchema).max(RECOMMENDED_SPACES_LIMIT),
});

export const recommendedSpaces = defineQuery({
  name: 'recommendedSpaces',
  params: z.object({
    limit: z.number().int().min(1).max(RECOMMENDED_SPACES_LIMIT).default(6),
  }),
  sampleParams: { limit: 6 },
  entryChannel: false,
  result: recommendedSpacesResultSchema,
});

export type RecommendedSpacesResult = z.infer<
  typeof recommendedSpacesResultSchema
>;
