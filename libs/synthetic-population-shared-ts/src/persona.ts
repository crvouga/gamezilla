import type { Random } from '@pkgs/uuid-shared-ts/create-id';
import { createHarnessIds } from '@pkgs/uuid-shared-ts/seeded-create-id';
import { z } from 'zod';
import { localHourAt } from './daily-schedule';
import { HOME_REGIONS } from './persona-regions';
import { provisionUsername } from './persona-usernames';

export const SKILL_LEVELS = [
  'beginner',
  'casual',
  'intermediate',
  'strong',
] as const;
export const skillLevelSchema = z.enum(SKILL_LEVELS);
export type SkillLevel = z.infer<typeof skillLevelSchema>;

export const dailyScheduleSchema = z.object({
  timeZone: z.string().min(1).max(64),
  startHour: z.number().int().min(0).max(23),
  endHour: z.number().int().min(0).max(23),
});
export type DailySchedule = z.infer<typeof dailyScheduleSchema>;

export const personaSchema = z.object({
  schemaVersion: z.literal(2),
  username: z.string().min(3).max(24),
  avatar: z.string().min(1).max(2048),
  homeRegion: z.string().min(1).max(64),
  skillLevel: skillLevelSchema,
  favoriteGames: z.array(z.string().min(1).max(64)).max(3),
  dailySchedule: dailyScheduleSchema,
  thinkingTime: z.object({
    minMs: z.number().int().min(2000).max(20_000),
    maxMs: z.number().int().min(2000).max(20_000),
  }),
  rematchWeight: z.number().min(0).max(1),
  hostingWeight: z.number().min(0).max(1),
});
export type Persona = z.infer<typeof personaSchema>;

export const PERSONA_AVATAR_STYLES = [
  'adventurer',
  'avataaars',
  'lorelei',
  'micah',
  'miniavs',
  'notionists',
  'personas',
  'thumbs',
  'bottts',
  'croodles',
  'dylan',
] as const;

export type PersonaContext = {
  readonly games: readonly string[];
  readonly population: readonly (Pick<Persona, 'username'> &
    Partial<Pick<Persona, 'skillLevel' | 'favoriteGames'>>)[];
  readonly nowMs: number;
};

function pick<T>(items: readonly T[], random: Random): T {
  const item =
    items[Math.min(items.length - 1, Math.floor(random() * items.length))];
  if (item === undefined) throw new Error('Cannot pick from an empty list');
  return item;
}
function leastRepresented<T>(
  candidates: readonly T[],
  counts: (c: T) => number
) {
  const fewest = Math.min(...candidates.map(counts));
  return candidates.filter((candidate) => counts(candidate) === fewest);
}
function favoriteGames(context: PersonaContext, random: Random): string[] {
  if (context.games.length === 0) return [];
  const first = pick(
    leastRepresented(
      context.games,
      (game) =>
        context.population.filter((p) => p.favoriteGames?.includes(game)).length
    ),
    random
  );
  const favorites = [first];
  const more = Math.floor(random() * 3);
  const others = context.games.filter((game) => game !== first);
  for (let index = 0; index < more && others.length > 0; index += 1) {
    const [next] = others.splice(Math.floor(random() * others.length), 1);
    if (next !== undefined) favorites.push(next);
  }
  return favorites;
}
function dailySchedule(
  timeZone: string,
  nowMs: number,
  random: Random
): DailySchedule {
  const length = 3 + Math.floor(random() * 7);
  const hour = Math.floor(localHourAt(timeZone, nowMs));
  const startHour = (hour - Math.floor(random() * (length - 1)) + 24) % 24;
  return { timeZone, startHour, endHour: (startHour + length) % 24 };
}

export function provisionPersona(
  id: string,
  random: Random,
  context: PersonaContext
): Persona {
  const home = pick(HOME_REGIONS, random);
  const fastest = 2_000 + Math.floor(random() * 4) * 1_000;
  return {
    schemaVersion: 2,
    username: provisionUsername(
      random,
      context.population.map((p) => p.username),
      id
    ),
    avatar: JSON.stringify({
      style: pick(PERSONA_AVATAR_STYLES, random),
      seed: createHarnessIds(id).createId().replaceAll('-', '').slice(0, 12),
      options: {},
    }),
    homeRegion: home.region,
    skillLevel: pick(
      leastRepresented(
        SKILL_LEVELS,
        (level) =>
          context.population.filter((p) => p.skillLevel === level).length
      ),
      random
    ),
    favoriteGames: favoriteGames(context, random),
    dailySchedule: dailySchedule(home.timeZone, context.nowMs, random),
    thinkingTime: {
      minMs: fastest,
      maxMs: fastest + 4_000 + Math.floor(random() * 7) * 1_000,
    },
    rematchWeight: Math.round((0.2 + random() * 0.6) * 100) / 100,
    hostingWeight: Math.round((0.15 + random() * 0.35) * 100) / 100,
  };
}

export function personaRandom(id: string): Random {
  return createHarnessIds(`persona:${id}`).random;
}

export function readPersona(
  value: unknown,
  row: { readonly id: string; readonly username: string },
  context: PersonaContext
): Persona {
  const decoded = typeof value === 'string' ? safeJson(value) : value;
  const current = personaSchema.safeParse(decoded);
  if (current.success) return current.data;
  const legacy = legacyPersonalitySchema.safeParse(decoded);
  const upgraded = provisionPersona(row.id, personaRandom(row.id), context);
  return {
    ...upgraded,
    username: personaSchema.shape.username.safeParse(row.username).success
      ? row.username
      : upgraded.username,
    hostingWeight: legacy.success
      ? legacy.data.hostingWeight
      : upgraded.hostingWeight,
  };
}

export function parsePersona(value: unknown): Persona | null {
  const decoded = typeof value === 'string' ? safeJson(value) : value;
  const parsed = personaSchema.safeParse(decoded);
  return parsed.success ? parsed.data : null;
}

const legacyPersonalitySchema = z.object({
  hostingWeight: z.number().min(0).max(1),
  skill: z.string(),
});

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}
