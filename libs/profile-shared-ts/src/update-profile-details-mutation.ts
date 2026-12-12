import { userTextArg } from '@libs/moderation-shared-ts/moderated-args';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';
import { isTimeZone, playStyleSchema } from './social-types';

const emptyAsNull = (v: string | null | undefined) =>
  v === undefined || v === null || v === '' ? null : v;

const optionalPlace = userTextArg('placeName', z.string().trim().max(80))
  .nullable()
  .optional()
  .transform(emptyAsNull);

export const updateProfileDetailsArgs = z.object({
  city: optionalPlace,
  region: optionalPlace,
  country: optionalPlace,
  timezone: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (isTimeZone(v) ? v : null)),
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
    await tx.run(sql`
      INSERT INTO profile_details (
        id, owner_id, city, region, country, timezone, latitude_micros,
        longitude_micros, play_style, deleted_at
      ) VALUES (
        ${id}, ${id}, ${args.city}, ${args.region}, ${args.country},
        ${args.timezone}, ${args.latitudeMicros}, ${args.longitudeMicros},
        ${args.playStyle}, NULL
      )
      ON CONFLICT (owner_id) DO UPDATE SET
        city = EXCLUDED.city,
        region = EXCLUDED.region,
        country = EXCLUDED.country,
        timezone = EXCLUDED.timezone,
        latitude_micros = EXCLUDED.latitude_micros,
        longitude_micros = EXCLUDED.longitude_micros,
        play_style = EXCLUDED.play_style,
        deleted_at = NULL
    `);
  },
});
