export type FactValue = string | number | boolean | null | readonly string[];

export type Facts = Readonly<Record<string, FactValue>>;

export type FactPredicate =
  | 'always'
  | Readonly<
      Record<string, string | number | boolean | null | readonly string[]>
    >;

function asList(value: FactValue | undefined): readonly unknown[] {
  if (value === undefined) return [];
  if (Array.isArray(value)) return value;
  return [value];
}

function keyMatches(
  fact: FactValue | undefined,
  expected: string | number | boolean | null | readonly string[]
): boolean {
  const have = asList(fact);
  const want: readonly unknown[] = Array.isArray(expected)
    ? expected
    : [expected];
  if (fact === undefined) return want.includes(null);
  return have.some((value) => want.includes(value));
}

export function matchesPredicate(
  predicate: FactPredicate,
  facts: Facts
): boolean {
  if (predicate === 'always') return true;
  for (const [key, expected] of Object.entries(predicate)) {
    if (!keyMatches(facts[key], expected)) return false;
  }
  return true;
}

export function factsHash(facts: Facts): string {
  const keys = Object.keys(facts).sort();
  return keys.map((key) => `${key}=${JSON.stringify(facts[key])}`).join('&');
}
