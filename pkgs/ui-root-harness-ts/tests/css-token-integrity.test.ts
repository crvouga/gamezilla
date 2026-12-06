import { expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  GAME_SURFACE_NAMES,
  renderThemeCss,
  renderTokensCss,
} from '@pkgs/ui-root-shared-ts/css-vars';
import { DESIGN_SYSTEM_PACKAGES } from './css-resolution';

const PACKAGES_ROOT = join(import.meta.dirname, '..', '..');
const SCANNED_PACKAGES = [...DESIGN_SYSTEM_PACKAGES, 'ui-devtools-client-ts'];

function walkFiles(dir: string, suffix: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith(suffix))
    .map((file) => join(dir, file));
}

function sourceCssFiles(): string[] {
  return SCANNED_PACKAGES.flatMap((pkg) =>
    walkFiles(join(PACKAGES_ROOT, pkg, 'src'), '.css').filter(
      (file) => !file.endsWith('tokens.css') && !file.endsWith('theme.css')
    )
  );
}

function sourceTsxFiles(): string[] {
  return readdirSync(PACKAGES_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) =>
      walkFiles(join(PACKAGES_ROOT, entry.name, 'src'), '.tsx')
    );
}

function declaredTokenVariables(): Set<string> {
  const generated = `${renderTokensCss()}\n${renderThemeCss()}`;
  return new Set(
    [...generated.matchAll(/(--(?:ui-color|color)-[a-z0-9-]+)\s*:/g)].map(
      (match) => match[1] ?? ''
    )
  );
}

function unresolvedReferences(
  file: string,
  declared: ReadonlySet<string>
): string[] {
  const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const missing: string[] = [];
  for (const match of css.matchAll(
    /var\(\s*(--(?:ui-color|color)-[a-z0-9-]+)/g
  )) {
    const token = match[1] ?? '';
    if (!declared.has(token)) missing.push(`${file}: ${token}`);
  }
  return missing;
}

function duplicatedSurfaceOverrides(file: string): string[] {
  const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const hits: string[] = [];
  const pattern =
    /--(?:ui-color|color)-(?:background|surface|text)\s*:\s*var\(--ui-color-game-[^)]+\)/g;
  for (const match of css.matchAll(pattern)) {
    hits.push(`${file}: ${match[0]}`);
  }
  return hits;
}

test('every color token referenced by design-system CSS exists in tokens or theme CSS', () => {
  const declared = declaredTokenVariables();
  const files = sourceCssFiles();
  expect(files.length).toBeGreaterThan(0);
  const missing = files.flatMap((file) => unresolvedReferences(file, declared));
  expect(missing).toEqual([]);
});

test('no board stylesheet duplicates game-surface background, surface, or text remaps', () => {
  const duplicated = sourceCssFiles().flatMap(duplicatedSurfaceOverrides);
  expect(duplicated).toEqual([]);
});

test('every game surface is declared in tokens CSS and wired in board TSX', () => {
  const tokensCss = renderTokensCss();
  for (const surface of GAME_SURFACE_NAMES) {
    expect(tokensCss).toContain(`[data-game-surface="${surface}"]`);
  }
  const tsxFiles = sourceTsxFiles();
  const valid = new Set<string>(GAME_SURFACE_NAMES);
  const literalSurfaces = new Set<string>();
  for (const file of tsxFiles) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/data-game-surface="([a-z-]+)"/g)) {
      const name = match[1] ?? '';
      expect(valid.has(name), `${file}: ${name}`).toBe(true);
      literalSurfaces.add(name);
    }
  }
  const cellGrid = readFileSync(
    join(
      PACKAGES_ROOT,
      'game-board-ui-client-ts/src/cell-grid-board/index.tsx'
    ),
    'utf8'
  );
  expect(cellGrid).toContain("'quoridor'");
  expect(cellGrid).toContain("'sokoban'");
  expect(cellGrid).toContain("'battleship'");
  literalSurfaces.add('quoridor');
  expect([...literalSurfaces].sort()).toEqual([...GAME_SURFACE_NAMES].sort());
});
