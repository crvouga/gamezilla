import type { ModerationAction, StaticModerationCheck } from './check';
import { predicateCheck } from './check';

const SCHEME = /\b[a-z][a-z0-9+.-]*:\/\//i;
const WWW = /\bwww\s*\./i;
const DOMAIN =
  /\b[a-z0-9-]+\s*(?:\.|\(dot\)|\[dot\])\s*(?:com|net|org|io|gg|xyz|ru|ly|me|co|tk|app|dev|link|site|online|shop|top|info|biz|tv|cc)\b/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;

export function containsLink(text: string): boolean {
  return (
    SCHEME.test(text) || WWW.test(text) || DOMAIN.test(text) || EMAIL.test(text)
  );
}

export function linkCheck(options: {
  readonly id: string;
  readonly version: number;
  readonly action?: ModerationAction | undefined;
}): StaticModerationCheck {
  return predicateCheck({ ...options, code: 'link', matches: containsLink });
}
