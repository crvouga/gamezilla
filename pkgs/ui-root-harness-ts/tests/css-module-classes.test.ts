import { expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DESIGN_SYSTEM_PACKAGES } from './css-resolution';

const PACKAGES_ROOT = join(import.meta.dir, '..', '..');
const STYLESHEET_IMPORT = /import\s+(\w+)\s+from\s+'(\.[^']*\.module\.css)'/g;

type MissingClass = {
  readonly source: string;
  readonly stylesheet: string;
  readonly className: string;
};

function sourceFiles(pkg: string): string[] {
  const root = join(PACKAGES_ROOT, pkg, 'src');
  return (readdirSync(root, { recursive: true }) as string[])
    .map(String)
    .filter((file) => file.endsWith('.tsx') || file.endsWith('.ts'))
    .map((file) => join(root, file));
}

function declaredClasses(stylesheet: string): ReadonlySet<string> {
  const names = readFileSync(stylesheet, 'utf8').matchAll(
    /\.([A-Za-z_][\w-]*)/g
  );
  return new Set([...names].map((match) => match[1] ?? ''));
}

function readClassNames(source: string, binding: string): string[] {
  const reads = source.matchAll(
    new RegExp(`\\b${binding}\\[\\s*'([\\w-]+)'\\s*\\]`, 'g')
  );
  return [...reads].map((match) => match[1] ?? '');
}

function missingStylesheetClasses(file: string): MissingClass[] {
  const source = readFileSync(file, 'utf8');
  const missing: MissingClass[] = [];
  for (const [, binding = '', specifier = ''] of source.matchAll(
    STYLESHEET_IMPORT
  )) {
    const stylesheet = join(dirname(file), specifier);
    const declared = existsSync(stylesheet)
      ? declaredClasses(stylesheet)
      : new Set<string>();
    for (const className of readClassNames(source, binding)) {
      if (!declared.has(className))
        missing.push({ source: file, stylesheet, className });
    }
  }
  return missing;
}

// regression: space-shell-lost-its-layout-classes
test('the space shell reads the layout classes its stylesheet declares', () => {
  const shell = join(
    PACKAGES_ROOT,
    'space-ui-client-ts/src/space-shell/index.tsx'
  );
  const read = readFileSync(shell, 'utf8');
  expect(readClassNames(read, 'styles')).toContain('shell');
  expect(readClassNames(read, 'styles')).toContain('stage');
  expect(missingStylesheetClasses(shell)).toEqual([]);
});

test('every class a design-system component reads from its own stylesheet is declared there', () => {
  const missing = DESIGN_SYSTEM_PACKAGES.flatMap(sourceFiles).flatMap(
    missingStylesheetClasses
  );
  expect(missing).toEqual([]);
});
