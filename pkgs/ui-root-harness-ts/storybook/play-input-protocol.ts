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

const KEY = /\{(\/?)([^}>]+)(>?)\}|([^{}])/g;

export function playKeys(text: string): readonly PlayKey[] {
  return [...text.matchAll(KEY)].map(([, release, named, hold, character]) => ({
    press: release === '/' ? 'up' : hold === '>' ? 'down' : 'press',
    key: named ?? character ?? '',
  }));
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

export function isPlayInput(value: unknown): value is PlayInput {
  if (typeof value !== 'object' || value === null || !('kind' in value))
    return false;
  if (value.kind === 'click')
    return (
      'x' in value &&
      typeof value.x === 'number' &&
      'y' in value &&
      typeof value.y === 'number' &&
      'times' in value &&
      (value.times === 1 || value.times === 2)
    );
  return (
    value.kind === 'keys' &&
    'keys' in value &&
    Array.isArray(value.keys) &&
    value.keys.every(isPlayKey)
  );
}
