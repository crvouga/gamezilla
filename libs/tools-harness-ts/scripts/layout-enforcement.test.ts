import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LAYOUT_ENFORCEMENT,
  layoutEnforcementViolations,
} from './layout-enforcement';

const ROOT = join(import.meta.dir, '../../..');

function read(path: string): string | undefined {
  const full = join(ROOT, path);
  return existsSync(full) ? readFileSync(full, 'utf8') : undefined;
}

function packageOf(file: string): string {
  return file.split('/').slice(0, 2).join('/');
}

test('the repository keeps every layout stability enforcement point', () => {
  expect(
    [...new Set(LAYOUT_ENFORCEMENT.map(({ file }) => packageOf(file)))].flatMap(
      (pkg) => layoutEnforcementViolations(pkg, read)
    )
  ).toEqual([]);
});

for (const { file, holds } of LAYOUT_ENFORCEMENT) {
  test(`removing any enforcement from ${file} fails its lint`, () => {
    for (const held of holds) {
      const weakened = read(file)?.replaceAll(held, '');
      expect(
        layoutEnforcementViolations(packageOf(file), (path) =>
          path === file ? weakened : read(path)
        )
      ).not.toEqual([]);
    }
  });

  test(`deleting ${file} fails its lint`, () => {
    expect(
      layoutEnforcementViolations(packageOf(file), (path) =>
        path === file ? undefined : read(path)
      )
    ).toContainEqual(expect.stringContaining(`${file}: is missing`));
  });
}
