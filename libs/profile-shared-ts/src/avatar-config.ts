import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Random } from '@pkgs/uuid-shared-ts/create-id';

export const DEFAULT_AVATAR_STYLE = 'funEmoji';

const DEFAULT_MOUTH_OPTIONS = [
  'plain',
  'lilSmile',
  'shy',
  'cute',
  'wideSmile',
  'smileTeeth',
  'smileLol',
  'tongueOut',
  'kissHeart',
] as const;

const DEFAULT_EYE_OPTIONS = [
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
] as const;

export const DEFAULT_AVATAR_OPTIONS = {
  mouth: DEFAULT_MOUTH_OPTIONS,
  eyes: DEFAULT_EYE_OPTIONS,
} as const;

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
      mouth: [...DEFAULT_MOUTH_OPTIONS],
      eyes: [...DEFAULT_EYE_OPTIONS],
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
      out += present(RANDOM_SEED_CHARS[idx], 'RANDOM_SEED_CHARS[idx]');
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
  const style = JSON.stringify(config.style);
  const seed = JSON.stringify(config.seed);
  return `{"style":${style},"seed":${seed},"options":${canonicalJson(config.options)}}`;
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

function sortObjectKeys(_key: string, value: unknown): unknown {
  if (!isPlainObject(value) || value instanceof Date) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, value[key]])
  );
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(value, sortObjectKeys);
}
