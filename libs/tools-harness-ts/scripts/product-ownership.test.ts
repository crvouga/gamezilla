import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCssRules } from './design-materials';
import { designProfile } from './design-vocabulary';

const ROOT = join(import.meta.dir, '..', '..', '..');
const ASSET = /\.(svg|png|webp|jpe?g|gif|woff2?)$/;
const LAYOUT_ONLY = new Set([
  'display',
  'flex-direction',
  'flex',
  'box-sizing',
  'width',
  'height',
  'min-width',
  'min-height',
  'inline-size',
  'min-inline-size',
  'grid-area',
  'margin',
  'padding',
  'overflow',
  'visibility',
]);

function productPackages(): string[] {
  const candidates = [
    ...readdirSync(join(ROOT, 'libs')).map((name) => `libs/${name}`),
    ...readdirSync(join(ROOT, 'apps')).map((name) => `apps/${name}`),
    ...readdirSync(join(ROOT, 'pkgs')).map((name) => `pkgs/${name}`),
  ];
  return candidates.filter((pkg) => designProfile(pkg) === 'product');
}

function sourceFiles(pkg: string): string[] {
  const listed = Bun.spawnSync(['git', 'ls-files', '--', `${pkg}/src`], {
    cwd: ROOT,
  });
  return listed.stdout
    .toString()
    .split('\n')
    .filter((file) => file !== '');
}

const PRODUCT = productPackages().filter((pkg) => {
  try {
    readdirSync(join(ROOT, pkg, 'src'));
    return true;
  } catch {
    return false;
  }
});

test('the product packages are found', () => {
  expect(PRODUCT.length).toBeGreaterThan(20);
});

test('no product package owns an image, a font or an illustration', () => {
  const owned = PRODUCT.flatMap(sourceFiles).filter((file) => ASSET.test(file));
  expect(owned).toEqual([]);
});

function appearanceOf(file: string): string[] {
  return parseCssRules(readFileSync(join(ROOT, file), 'utf8')).flatMap((rule) =>
    rule.declarations
      .filter((declaration) => !LAYOUT_ONLY.has(declaration.property))
      .map((declaration) => `${file}: ${declaration.property}`)
  );
}

test('the only stylesheets a product owns say how it fills the viewport', () => {
  const stylesheets = PRODUCT.flatMap(sourceFiles).filter((file) =>
    file.endsWith('.css')
  );
  const appearance = stylesheets.flatMap(appearanceOf);
  expect(appearance).toEqual([]);
});
