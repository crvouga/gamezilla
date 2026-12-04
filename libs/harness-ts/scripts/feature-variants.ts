// @io-wall-ok filesystem
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isJsonRecord } from '../src/json-shapes';
import { SLICE_SCENARIOS, type SpecUnit, specWeight } from './spec-parts';

export const FEATURE_VARIANTS_PATH = '.cache/feature-variants.json';
export type FeatureVariants = Readonly<Record<string, number>>;

export function readFeatureVariants(
  packageDir: string
): FeatureVariants | null {
  const manifestPath = join(packageDir, 'package.json');
  if (!existsSync(manifestPath)) return null;
  const manifest: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (!declaresFeatureVariants(manifest)) return null;
  const path = join(packageDir, FEATURE_VARIANTS_PATH);
  if (!existsSync(path))
    throw new Error(
      `${path}: run bun spec:inputs to generate feature variants`
    );
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
  return parseFeatureVariants(raw, path);
}

function declaresFeatureVariants(manifest: unknown): boolean {
  if (!isJsonRecord(manifest) || !isJsonRecord(manifest['scripts']))
    return false;
  return manifest['scripts']['generate:feature-variants'] !== undefined;
}

function parseFeatureVariants(raw: unknown, path: string): FeatureVariants {
  if (!isJsonRecord(raw))
    throw new Error(`${path}: feature variants must be a JSON object`);
  const variants: Record<string, number> = {};
  for (const [file, count] of Object.entries(raw)) {
    if (typeof count !== 'number')
      throw new Error(`${path}: ${file} has a non-numeric variant count`);
    variants[file] = count;
  }
  return variants;
}

export function variantFeatureUnits(
  path: string,
  source: string,
  plan: FeatureVariants
): readonly SpecUnit[] {
  const variants = plan[basename(path)];
  if (variants === undefined || !Number.isInteger(variants) || variants < 1)
    throw new Error(
      `${path}: missing or invalid feature variants; run bun spec:inputs`
    );
  const scenarios = specWeight(path, source);
  const perFile = Math.max(1, Math.floor(SLICE_SCENARIOS / variants));
  const count = Math.ceil(scenarios / perFile);
  return Array.from({ length: count }, (_, index) => ({
    path,
    ...(count === 1 ? {} : { slice: { index, count } }),
    variants,
    weight:
      (Math.floor(scenarios / count) + (index < scenarios % count ? 1 : 0)) *
      variants,
  }));
}
