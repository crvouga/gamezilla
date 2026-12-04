export type VariantRequirements = {
  readonly packageName: string;
  readonly variants: readonly string[];
  readonly required: Readonly<Record<string, readonly string[]>>;
};

import { isRecord } from './records';

const isStrings = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

export function isVariantRequirements(
  value: unknown
): value is VariantRequirements {
  if (!isRecord(value)) return false;
  const required = value['required'];
  return (
    typeof value['packageName'] === 'string' &&
    isStrings(value['variants']) &&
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
