export const PLAY_INPUT_BINDING = '__playInput__';

export type PlayKey = {
  readonly press: 'press' | 'down' | 'up';
  readonly key: string;
};

export type PlayInput =
  | {
      readonly kind: 'click';
      readonly x: number;
      readonly y: number;
      readonly times: 1 | 2;
    }
  | { readonly kind: 'keys'; readonly keys: readonly PlayKey[] };

const KEY = /\{(\/?)([^}>]+?)(?:(>)(\d*)(\/?))?\}|([^{}])/g;

function heldKeys(key: string, times: string, releases: string): PlayKey[] {
  const held = Array.from({ length: Math.max(1, Number(times)) }, () => ({
    press: 'down' as const,
    key,
  }));
  return releases === '/' ? [...held, { press: 'up', key }] : held;
}

function keysOf(match: RegExpMatchArray): readonly PlayKey[] {
  const [, release, named, hold, times, releases, character] = match;
  if (named === undefined) return [{ press: 'press', key: character ?? '' }];
  if (release === '/') return [{ press: 'up', key: named }];
  if (hold === undefined) return [{ press: 'press', key: named }];
  return heldKeys(named, times ?? '', releases ?? '');
}

export function playKeys(text: string): readonly PlayKey[] {
  return [...text.matchAll(KEY)].flatMap(keysOf);
}

function isPlayKey(value: unknown): value is PlayKey {
  return (
    typeof value === 'object' &&
    value !== null &&
    'key' in value &&
    typeof value.key === 'string' &&
    'press' in value &&
    (value.press === 'press' || value.press === 'down' || value.press === 'up')
  );
}

function isPlayClick(value: object): boolean {
  return (
    'x' in value &&
    typeof value.x === 'number' &&
    'y' in value &&
    typeof value.y === 'number' &&
    'times' in value &&
    (value.times === 1 || value.times === 2)
  );
}

function arePlayKeys(value: object): boolean {
  return (
    'keys' in value && Array.isArray(value.keys) && value.keys.every(isPlayKey)
  );
}

export function isPlayInput(value: unknown): value is PlayInput {
  if (typeof value !== 'object' || value === null || !('kind' in value))
    return false;
  if (value.kind === 'click') return isPlayClick(value);
  return value.kind === 'keys' && arePlayKeys(value);
}
