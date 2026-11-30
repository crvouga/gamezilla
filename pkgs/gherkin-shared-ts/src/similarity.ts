const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'is',
  'are',
  'to',
  'of',
  'and',
  'as',
  'his',
  'her',
  'their',
  'them',
  'themselves',
  'has',
  'have',
  'that',
  'this',
  'it',
  'its',
]);

const FILLER = new Set([
  '_',
  'again',
  'still',
  'own',
  'open',
  'now',
  'then',
  'already',
  'just',
  'also',
  'back',
  'can',
  'could',
  'will',
  'would',
  'be',
  'been',
  'being',
  'do',
  'does',
  'did',
  'in',
  'on',
  'at',
  'for',
  'with',
  'from',
  'by',
  'up',
]);

const NEGATION = new Set([
  'not',
  'no',
  'never',
  'nobody',
  'nothing',
  'cannot',
  'without',
]);

function stem(token: string): string {
  if (token.startsWith('parameter_')) return token;
  if (token.length <= 3) return token;
  return token
    .replace(/ies$/, 'y')
    .replace(/(ing|ed|es)$/, '')
    .replace(/s$/, '');
}

export function normalizeStepText(text: string): readonly string[] {
  return text
    .toLowerCase()
    .replace(
      /\{([^}]*)\}/g,
      (_match, type: string) => ` parameter_${type || 'any'} `
    )
    .replace(/\bat once\b/g, ' immediately ')
    .replace(
      /\b(?:is|are)\s+(?:(?:not|still|already|now|yet|currently)\s+)*[a-z]+?(ing|ed)\b/g,
      (phrase, aspect: string) =>
        `${phrase} aspect_${aspect === 'ing' ? 'pending' : 'complete'}`
    )
    .replace(/'s\b/g, '')
    .replace(/[^a-z0-9_ ]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0 && !STOP_WORDS.has(token))
    .map(stem);
}

function multisetDifference(
  a: readonly string[],
  b: readonly string[]
): string[] {
  const counts = new Map<string, number>();
  for (const token of a) counts.set(token, (counts.get(token) ?? 0) + 1);
  for (const token of b) counts.set(token, (counts.get(token) ?? 0) - 1);
  const out: string[] = [];
  for (const [token, n] of counts) {
    for (let i = 0; i < Math.abs(n); i++) out.push(token);
  }
  return out;
}

function negated(tokens: readonly string[]): boolean {
  return tokens.some((token) => NEGATION.has(token));
}

export function sameBehavior(
  a: readonly string[],
  b: readonly string[]
): boolean {
  if (negated(a) !== negated(b)) return false;
  const arity = (tokens: readonly string[]) =>
    tokens.filter((t) => t === '_' || t.startsWith('parameter_')).length;
  if (arity(a) !== arity(b)) return false;
  const diff = multisetDifference(a, b);
  return diff.every((token) => FILLER.has(token));
}

export type NearDuplicate<T> = {
  readonly a: T;
  readonly b: T;
};

export function nearDuplicates<T>(
  items: readonly T[],
  textOf: (item: T) => string,
  kindOf: (item: T) => string = () => ''
): readonly NearDuplicate<T>[] {
  const tokens = items.map((item) => normalizeStepText(textOf(item)));
  const out: NearDuplicate<T>[] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (a === undefined || b === undefined) continue;
      if (textOf(a) === textOf(b) || kindOf(a) !== kindOf(b)) continue;
      if (sameBehavior(tokens[i] ?? [], tokens[j] ?? [])) out.push({ a, b });
    }
  }
  return out;
}
