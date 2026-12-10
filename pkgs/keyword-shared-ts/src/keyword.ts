import type { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';

declare const KeywordBrand: unique symbol;

export type Keyword = string & { readonly [KeywordBrand]: 'keyword' };

export const CLOJURE_KEBAB_SEGMENT = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

export const KEYWORD_SEGMENT_MIN_LENGTH = 2;

export const KEYWORD_SEGMENT_MAX_LENGTH = 64;

export const KEYWORD_NAMESPACE_MAX_SEGMENTS = 16;

export const KEYWORD_MAX_LENGTH = 256;

assert.ok(
  KEYWORD_SEGMENT_MIN_LENGTH <= KEYWORD_SEGMENT_MAX_LENGTH,
  'Tiger: KEYWORD_SEGMENT_MIN_LENGTH must not exceed KEYWORD_SEGMENT_MAX_LENGTH'
);
assert.ok(
  KEYWORD_NAMESPACE_MAX_SEGMENTS >= 1,
  'Tiger: KEYWORD_NAMESPACE_MAX_SEGMENTS must allow at least one namespace segment'
);
assert.ok(
  KEYWORD_MAX_LENGTH >=
    KEYWORD_SEGMENT_MIN_LENGTH + 1 + KEYWORD_SEGMENT_MIN_LENGTH,
  'Tiger: KEYWORD_MAX_LENGTH must fit a minimal valid key (prefix/local plus one slash)'
);

export const CLOJURE_NAMESPACED_KEYWORD_REGEX =
  /^(?!.*\s)(?:[a-z][a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z][a-z0-9]+(?:-[a-z0-9]+)*)*)\/[a-z][a-z0-9]+(?:-[a-z0-9]+)*$/;

assert.ok(
  CLOJURE_NAMESPACED_KEYWORD_REGEX.test('todo/title'),
  'CLOJURE_NAMESPACED_KEYWORD_REGEX must match valid keywords'
);
assert.ok(
  !CLOJURE_NAMESPACED_KEYWORD_REGEX.test('todo/title '),
  'CLOJURE_NAMESPACED_KEYWORD_REGEX must not match invalid keywords'
);
assert.ok(
  !CLOJURE_NAMESPACED_KEYWORD_REGEX.test('todo/title\n'),
  'CLOJURE_NAMESPACED_KEYWORD_REGEX must not match invalid keywords'
);

export type JoinDot<T extends readonly string[]> = T extends readonly [
  infer First extends string,
  ...infer Rest extends readonly string[],
]
  ? Rest extends readonly []
    ? First
    : `${First}.${JoinDot<Rest>}`
  : string;

function isJoinedPrefixOf<const S extends readonly string[]>(
  value: string,
  segments: S
): value is JoinDot<S> {
  return value === segments.join('.');
}

function isWireKebabSegment(seg: string): boolean {
  if (!CLOJURE_KEBAB_SEGMENT.test(seg)) return false;
  if (seg.length < KEYWORD_SEGMENT_MIN_LENGTH) return false;
  if (seg.length > KEYWORD_SEGMENT_MAX_LENGTH) return false;
  return true;
}

function isWireNamespacePrefix(prefix: string): boolean {
  if (prefix.startsWith('.')) return false;
  if (prefix.endsWith('.')) return false;
  if (prefix.includes('..')) return false;
  const segments = prefix.split('.');
  if (segments.length > KEYWORD_NAMESPACE_MAX_SEGMENTS) return false;
  for (const seg of segments) {
    if (seg.length === 0) return false;
    if (!isWireKebabSegment(seg)) return false;
  }
  return true;
}

export function isKebabSegment(seg: unknown): seg is string {
  return typeof seg === 'string' && isWireKebabSegment(seg);
}

export function isNamespacePrefix(prefix: unknown): prefix is string {
  if (typeof prefix !== 'string') return false;
  if (prefix.length === 0) return false;
  return isWireNamespacePrefix(prefix);
}

export function isLocalName(name: unknown): name is string {
  if (typeof name !== 'string') return false;
  return isWireKebabSegment(name);
}

function isAsciiKeywordCharset(key: string): boolean {
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    if (c >= 97 && c <= 122) continue;
    if (c >= 48 && c <= 57) continue;
    if (c === 46) continue;
    if (c === 45) continue;
    if (c === 47) continue;
    return false;
  }
  return true;
}

const KNOWN_KEYWORDS_MAX = 4096;
const knownKeywords = new Set<string>();

function rememberKeyword(key: string): void {
  if (knownKeywords.size >= KNOWN_KEYWORDS_MAX) knownKeywords.clear();
  knownKeywords.add(key);
}

export function isNamespacedKeyword(key: unknown): key is Keyword {
  if (typeof key !== 'string') return false;
  if (knownKeywords.has(key)) return true;
  if (!isUncachedNamespacedKeyword(key)) return false;
  rememberKeyword(key);
  return true;
}

function isUncachedNamespacedKeyword(key: string): boolean {
  if (key.length === 0) return false;
  if (key.length > KEYWORD_MAX_LENGTH) return false;
  if (!isAsciiKeywordCharset(key)) return false;
  const slash = key.indexOf('/');
  if (slash <= 0) return false;
  if (slash !== key.lastIndexOf('/')) return false;
  const ns = key.slice(0, slash);
  const local = key.slice(slash + 1);
  if (local.length === 0) return false;
  if (!isWireNamespacePrefix(ns)) return false;
  if (!isWireKebabSegment(local)) return false;
  return true;
}

export function asKeyword<const S extends string>(key: S): S & Keyword {
  assert.ok(
    isNamespacedKeyword(key),
    'Tiger: asKeyword requires a valid namespaced keyword',
    { key }
  );
  return key;
}

export function assertKeyword<const S extends string>(key: S): S & Keyword {
  return asKeyword(key);
}

export function assertKeywordRecord(
  a: Assert,
  record: Record<string, unknown>,
  label: string
): asserts record is Record<Keyword, unknown> {
  if (!a.isEnabled()) return;
  a.ok(
    record !== null && typeof record === 'object' && !Array.isArray(record),
    `${label} must be a plain record`
  );
  for (const key of Object.keys(record)) {
    a.ok(
      isNamespacedKeyword(key),
      `${label} contains a non-keyword key: must be a Clojure-style namespaced keyword`,
      { key }
    );
  }
}

export function asKeywordRecord<T>(
  record: Record<string, T>,
  label: string
): Record<Keyword, T> {
  assertKeywordRecord(assert, record, label);
  return record;
}

export const freezeAsKeywordMap = asKeywordRecord;

export function namespacePrefixOf(key: string): string | null {
  const slash = key.indexOf('/');
  if (slash <= 0) return null;
  if (slash !== key.lastIndexOf('/')) return null;
  return key.slice(0, slash);
}

export function assertNamespacePrefix(a: Assert, value: string): void {
  a.ok(
    isWireNamespacePrefix(value),
    `namespace prefix must be 1–${KEYWORD_NAMESPACE_MAX_SEGMENTS} dot-separated kebab segments, each ${KEYWORD_SEGMENT_MIN_LENGTH}–${KEYWORD_SEGMENT_MAX_LENGTH} chars (lowercase ASCII, single hyphens between alnum groups); no empty segments`
  );
}

export function assertLocalName(a: Assert, value: string): void {
  if (!a.isEnabled()) return;
  a.nonEmptyString(value, 'keyword local name must be non-empty');
  a.ok(!value.includes('/'), 'keyword local name must not contain /');
  a.ok(!value.includes('.'), 'keyword local name must not contain .');
  a.ok(
    isLocalName(value),
    `keyword local name must be kebab-case ASCII, ${KEYWORD_SEGMENT_MIN_LENGTH}–${KEYWORD_SEGMENT_MAX_LENGTH} chars (lowercase letter first, then alnum/hyphens; no leading/trailing/consecutive hyphens)`
  );
}

export function assertNamespacedKeyword(
  a: Assert,
  fullKey: string
): asserts fullKey is Keyword {
  a.ok(
    isNamespacedKeyword(fullKey),
    `keyword must be ASCII namespaced kebab-case, at most ${KEYWORD_MAX_LENGTH} chars, one '/', strict segment lengths`,
    { fullKey }
  );
}

export function joinKeywordSegments<const Segments extends readonly string[]>(
  ...segments: Segments
): JoinDot<Segments> {
  assert.ok(
    segments.length > 0,
    'joinKeywordSegments requires at least one segment'
  );
  for (const seg of segments) {
    assert.nonEmptyString(seg, 'each keyword segment must be non-empty');
    assertLocalName(assert, seg);
  }
  const prefix = segments.join('.');
  assert.ok(
    isJoinedPrefixOf(prefix, segments),
    'joined prefix must be the dot-join of the segments'
  );
  assertNamespacePrefix(assert, prefix);
  assert.ok(
    prefix.length <= KEYWORD_MAX_LENGTH - 1 - KEYWORD_SEGMENT_MIN_LENGTH,
    'Tiger: joined prefix leaves no room for slash and a minimal local segment'
  );
  return prefix;
}
