import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';
import {
  PROFILE_BIO_MAX_LENGTH,
  PROFILE_DISPLAY_NAME_MAX_LENGTH,
  PROFILE_LIST_MAX_ITEMS,
  playStyleSchema,
} from './social-types';

const optionalShortText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v === undefined || v === null || v === '' ? null : v));

const stringList = z
  .array(z.string().trim().min(1).max(40))
  .max(PROFILE_LIST_MAX_ITEMS)
  .default([]);

export const updateProfileDetailsArgs = z.object({
  displayName: optionalShortText(PROFILE_DISPLAY_NAME_MAX_LENGTH),
  bio: optionalShortText(PROFILE_BIO_MAX_LENGTH),
  streetAddress: optionalShortText(160),
  city: optionalShortText(80),
  region: optionalShortText(80),
  postalCode: optionalShortText(32),
  country: optionalShortText(80),
  timezone: optionalShortText(64),
  latitudeMicros: z
    .number()
    .int()
    .min(-90_000_000)
    .max(90_000_000)
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  longitudeMicros: z
    .number()
    .int()
    .min(-180_000_000)
    .max(180_000_000)
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  languages: stringList,
  favoriteGames: stringList,
  interests: stringList,
  playStyle: playStyleSchema
    .nullable()
    .optional()
    .transform((v) => v ?? null),
});

export type UpdateProfileDetailsInput = z.input<
  typeof updateProfileDetailsArgs
>;

export const updateProfileDetailsMutation = defineMutation({
  name: 'updateProfileDetails',
  args: updateProfileDetailsArgs,
  async run({ tx, env }, args) {
    const id = env.actorId;
    const languagesJson = JSON.stringify(args.languages);
    const gamesJson = JSON.stringify(args.favoriteGames);
    const interestsJson = JSON.stringify(args.interests);
    await tx.run(sql`
      INSERT INTO profile_details (
        id, owner_id, display_name, bio, street_address, city, region,
        postal_code, country, timezone, latitude_micros, longitude_micros,
        languages, favorite_games, interests, play_style, deleted_at
      ) VALUES (
        ${id}, ${id}, ${args.displayName}, ${args.bio}, ${args.streetAddress},
        ${args.city}, ${args.region}, ${args.postalCode}, ${args.country},
        ${args.timezone}, ${args.latitudeMicros}, ${args.longitudeMicros},
        ${languagesJson}, ${gamesJson}, ${interestsJson}, ${args.playStyle}, NULL
      )
      ON CONFLICT (owner_id) DO UPDATE SET
        display_name = EXCLUDED.display_name,
        bio = EXCLUDED.bio,
        street_address = EXCLUDED.street_address,
        city = EXCLUDED.city,
        region = EXCLUDED.region,
        postal_code = EXCLUDED.postal_code,
        country = EXCLUDED.country,
        timezone = EXCLUDED.timezone,
        latitude_micros = EXCLUDED.latitude_micros,
        longitude_micros = EXCLUDED.longitude_micros,
        languages = EXCLUDED.languages,
        favorite_games = EXCLUDED.favorite_games,
        interests = EXCLUDED.interests,
        play_style = EXCLUDED.play_style,
        deleted_at = NULL
    `);
  },
});
