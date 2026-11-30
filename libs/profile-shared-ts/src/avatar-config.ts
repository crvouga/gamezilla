import type { Random } from '@pkgs/uuid-shared-ts/create-id';

export const DEFAULT_AVATAR_STYLE = 'funEmoji';

export const DEFAULT_AVATAR_OPTIONS: Readonly<Record<string, unknown>> = {
  mouth: [
    'plain',
    'lilSmile',
    'shy',
    'cute',
    'wideSmile',
    'smileTeeth',
    'smileLol',
    'tongueOut',
    'kissHeart',
  ],
  eyes: [
    'cute',
    'wink',
    'wink2',
    'plain',
    'glasses',
    'closed',
    'love',
    'stars',
    'shades',
    'closed2',
  ],
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export type AvatarConfig = {
  style: string;
  seed: string;
  options: Record<string, unknown>;
};

export function createDefaultAvatarConfig(
  profileEntityId: string
): AvatarConfig {
  return {
    style: DEFAULT_AVATAR_STYLE,
    seed: profileEntityId,
    options: {
      mouth: [...(DEFAULT_AVATAR_OPTIONS['mouth'] as string[])],
      eyes: [...(DEFAULT_AVATAR_OPTIONS['eyes'] as string[])],
    },
  };
}

const RANDOM_SEED_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

export class AvatarSeedGenerator {
  constructor(private readonly random: Random) {}

  generate(length = 12): string {
    let out = '';
    for (let i = 0; i < length; i++) {
      const idx = Math.floor(this.random() * RANDOM_SEED_CHARS.length);
      out += RANDOM_SEED_CHARS[idx]!;
    }
    return out;
  }
}

function tryParseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function pickStyle(o: Record<string, unknown>): string {
  const v = o['style'];
  return typeof v === 'string' && v.length > 0 ? v : DEFAULT_AVATAR_STYLE;
}

function pickOptions(o: Record<string, unknown>): Record<string, unknown> {
  const opt = o['options'];
  if (isPlainObject(opt)) {
    return opt;
  }
  return {};
}

function avatarConfigFromObject(o: Record<string, unknown>): AvatarConfig {
  const seed = typeof o['seed'] === 'string' ? o['seed'] : '';
  return { style: pickStyle(o), seed, options: pickOptions(o) };
}

export function parseAvatarConfig(raw: unknown): AvatarConfig | null {
  if (typeof raw === 'string') {
    const o = tryParseJsonObject(raw);
    return o === null ? null : avatarConfigFromObject(o);
  }
  if (isPlainObject(raw)) {
    return avatarConfigFromObject(raw);
  }
  return null;
}

export function serializeAvatarConfig(config: AvatarConfig): string {
  return JSON.stringify({
    style: config.style,
    seed: config.seed,
    options: sortKeysDeep(config.options),
  });
}

export function serializeDefaultAvatarConfig(profileEntityId: string): string {
  return serializeAvatarConfig(createDefaultAvatarConfig(profileEntityId));
}

export function resolveAvatarSeed(
  config: AvatarConfig,
  identitySeedFallback: string
): string {
  const t = config.seed.trim();
  return t.length > 0 ? t : identitySeedFallback;
}

export function configsEqual(a: AvatarConfig, b: AvatarConfig): boolean {
  return serializeAvatarConfig(a) === serializeAvatarConfig(b);
}

function canonicalize(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonicalize);
  return isPlainObject(v) && !(v instanceof Date) ? sortKeysDeep(v) : v;
}

function sortKeysDeep(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.keys(obj)
      .sort()
      .map((k) => [k, canonicalize(obj[k])])
  );
}
