import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (file: string) =>
  readFileSync(join(import.meta.dir, '../src', file), 'utf8');
const hosts = read('hosts.css');
const tokens = read('tokens.css');

/** Every `font-family` a host role's own rules set. */
function families(role: string): string[] {
  return hosts
    .split(`\n  .${role} {`)
    .slice(1)
    .flatMap((rule) => {
      const set = /font-family: ([^;]+);/.exec(rule.split('}')[0] ?? '')?.[1];
      return set === undefined ? [] : [set];
    });
}

// regression: numerals-in-display-face
test('every number is set in the tabular sans face, never the display face', () => {
  expect(families('textNumeral')).toEqual(['var(--ui-font-sans)']);
  expect(families('textStat')).toEqual(['var(--ui-text-stat-family)']);
  expect(tokens).toContain('--ui-text-stat-family: var(--ui-font-sans);');
});
