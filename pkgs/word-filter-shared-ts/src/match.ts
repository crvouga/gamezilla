import { ALLOWED_WORDS, BLOCKED_TERMS } from './blocklist';

const SUBSTITUTIONS: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  $: 's',
  '!': 'i',
  '|': 'i',
};

export function normalizeForMatch(raw: string): string {
  return raw
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z]/g, (char) => SUBSTITUTIONS[char] ?? '');
}

function termPattern(term: string): RegExp {
  const runs = normalizeForMatch(term).match(/([a-z])\1*/g) ?? [];
  return new RegExp(runs.map((run) => `${run[0]}{${run.length},}`).join(''));
}

const BLOCKED_PATTERNS = BLOCKED_TERMS.map(termPattern);

const ALLOWED_PATTERN =
  ALLOWED_WORDS.length === 0
    ? null
    : new RegExp(
        ALLOWED_WORDS.map((w) => termPattern(w).source).join('|'),
        'g'
      );

export function containsAllowedWord(raw: string): boolean {
  if (ALLOWED_PATTERN === null) return false;
  ALLOWED_PATTERN.lastIndex = 0;
  return ALLOWED_PATTERN.test(normalizeForMatch(raw));
}

export function containsBlockedTerm(raw: string): boolean {
  const normalized = normalizeForMatch(raw);
  if (normalized.length === 0) return false;
  const pieces =
    ALLOWED_PATTERN === null ? [normalized] : normalized.split(ALLOWED_PATTERN);
  return pieces.some((piece) =>
    BLOCKED_PATTERNS.some((pattern) => pattern.test(piece))
  );
}
