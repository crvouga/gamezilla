export type VariantRequirements = {
  readonly packageName: string;
  readonly variants: readonly string[];
  readonly required: Readonly<Record<string, readonly string[]>>;
};

const isStrings = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

export function isVariantRequirements(
  value: unknown
): value is VariantRequirements {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  const required = record['required'];
  return (
    typeof record['packageName'] === 'string' &&
    isStrings(record['variants']) &&
    typeof required === 'object' &&
    required !== null &&
    !Array.isArray(required) &&
    Object.values(required).every(isStrings)
  );
}

export type SpecVariants = {
  readonly required: readonly string[];
  readonly variants: readonly string[];
};

export function specVariants(
  declarations: readonly VariantRequirements[]
): ReadonlyMap<string, SpecVariants> {
  const required = new Map<string, Set<string>>();
  const variants = new Map<string, Set<string>>();
  for (const declaration of declarations)
    for (const [spec, ids] of Object.entries(declaration.required)) {
      const needs = required.get(spec) ?? new Set<string>();
      const known = variants.get(spec) ?? new Set<string>();
      for (const id of ids) needs.add(id);
      for (const id of [...declaration.variants, ...ids]) known.add(id);
      required.set(spec, needs);
      variants.set(spec, known);
    }
  return new Map(
    [...required].map(([spec, needs]) => [
      spec,
      {
        required: [...needs].sort(),
        variants: [...(variants.get(spec) ?? [])].sort(),
      },
    ])
  );
}
