#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  renderCatalogIndex,
  renderPackageCatalog,
} from '@pkgs/gherkin-shared-ts/catalog';
import type { ExtractedStep } from '@pkgs/gherkin-shared-ts/extract';
import { REPO_ROOT } from './spec-constants';
import type { SpecPackage } from './spec-packages';
import { importedSteps, sharedSteps, specPackages } from './spec-packages';

export const PACKAGE_CATALOG = 'STEPS_CATALOG.md';
export const INDEX_CATALOG = 'docs/STEPS_CATALOG.md';

type Rendered = { readonly path: string; readonly content: string };

export function renderCatalogs(
  packages: readonly SpecPackage[],
  shared: readonly ExtractedStep[]
): readonly Rendered[] {
  const out: Rendered[] = packages.map((pkg) => ({
    path: `${pkg.dir}/${PACKAGE_CATALOG}`,
    content: renderPackageCatalog(pkg, shared, importedSteps(pkg, packages)),
  }));
  out.push({
    path: INDEX_CATALOG,
    content: renderCatalogIndex(
      packages,
      (pkg) => `../${pkg.dir}/${PACKAGE_CATALOG}`
    ),
  });
  return out;
}

if (import.meta.main) {
  const packages = specPackages();
  const shared = sharedSteps();
  const files = renderCatalogs(packages, shared.steps);
  for (const file of files) {
    const full = join(REPO_ROOT, file.path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, file.content);
  }
  process.stdout.write(
    `spec:catalog: wrote ${String(files.length)} step catalogs\n`
  );
}
