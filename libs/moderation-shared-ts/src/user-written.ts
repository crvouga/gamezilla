import { z } from 'zod';
import type { ContentKind } from './policy';

declare const writtenAs: unique symbol;

export type UserWritten<K extends ContentKind = ContentKind> = {
  readonly [writtenAs]: K;
};

function isWritten<K extends ContentKind>(
  value: unknown
): value is UserWritten<K> {
  return typeof value === 'string';
}

export function userWritten<K extends ContentKind>(
  _kind: K
): z.ZodType<UserWritten<K>, UserWritten<K>> {
  return z.custom<UserWritten<K>>((value) => isWritten<K>(value));
}

export function markWritten<K extends ContentKind>(
  _kind: K,
  value: string
): UserWritten<K> {
  const marked: unknown = value;
  if (isWritten<K>(marked)) return marked;
  throw new TypeError('moderation: user text must be a string');
}

export function writtenText<K extends ContentKind>(
  _kind: K,
  value: unknown
): UserWritten<K> | null {
  return value !== '' && isWritten<K>(value) ? value : null;
}

export function storedText(value: UserWritten | string): string;
export function storedText(
  value: UserWritten | string | null | undefined
): string | null;
export function storedText(
  value: UserWritten | string | null | undefined
): string | null {
  const stored: unknown = value;
  return typeof stored === 'string' ? stored : null;
}
