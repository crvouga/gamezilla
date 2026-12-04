import { expect, test } from 'bun:test';
import { isSourceModule, sourceCommentViolations } from './source-comments';

test('source comments are rejected wherever JavaScript, TypeScript or JSX accepts one', () => {
  const text = [
    '// first',
    'const view = <Box>{/* second */}<Panel /></Box>; // third',
    '/* fourth */ export type T = string /* fifth */;',
    '/** sixth */',
  ].join('\n');
  expect(
    sourceCommentViolations('story.tsx', text).map((issue) =>
      issue.split(':').slice(1, 3).join(':')
    )
  ).toEqual(['1:1', '2:20', '2:50', '3:1', '3:37', '4:1']);
});

test('strings, templates, regular expressions, JSX text and the interpreter line remain valid', () => {
  const text = [
    '#!/usr/bin/env bun',
    'const path = /[/*]+/;',
    'const line = "// actual text";',
    'const multiline = `/* literal */ ${line}`;',
    'const node = <p>/* text */ // text</p>;',
  ].join('\n');
  expect(sourceCommentViolations('example.tsx', text)).toEqual([]);
  expect(
    sourceCommentViolations('example.ts', 'const x = `text ${1 /* real */}`;')
  ).toHaveLength(1);
});

test('machine directives accept the consumed payload only', () => {
  expect(
    sourceCommentViolations('wall.ts', '// @io-wall-ok clock timers')
  ).toEqual([]);
  expect(sourceCommentViolations('wall.ts', '// @io-wall-ok')).toHaveLength(1);
  expect(
    sourceCommentViolations('wall.ts', '// @io-wall-ok everything')
  ).toHaveLength(1);
  expect(
    sourceCommentViolations('api.test.ts', '// @ts-expect-error')
  ).toHaveLength(1);
  expect(
    sourceCommentViolations(
      'wall.ts',
      '// @io-wall-ok because the clock is required'
    )
  ).toHaveLength(1);
  expect(
    sourceCommentViolations(
      'api.test.ts',
      '// regression: missing-value',
      () => 'api.test.ts'
    )
  ).toEqual([]);
  expect(
    sourceCommentViolations(
      'other.test.ts',
      '// regression: missing-value',
      () => 'api.test.ts'
    )
  ).toHaveLength(1);
  expect(sourceCommentViolations('element.tsx', '// @durable-name')).toEqual(
    []
  );
});

test('root configuration and package modules share the rule', () => {
  for (const file of [
    '.syncpackrc.cjs',
    'oxlint.config.mts',
    'scripts/tool.cts',
    'libs/ui/src/example.jsx',
  ])
    expect(isSourceModule(file)).toBe(true);
  expect(isSourceModule('README.md')).toBe(false);
  expect(isSourceModule('.agents/skills/statechart/scripts/cli.ts')).toBe(
    true
  );
});

test('JavaScript annotations retain checked types while rejecting prose', () => {
  expect(
    sourceCommentViolations(
      'api.cjs',
      '/** @param {string} name */ function api(name) {}'
    )
  ).toEqual([]);
  expect(
    sourceCommentViolations(
      'api.cjs',
      '/** @param {string} name Explains the code */ function api(name) {}'
    )
  ).toHaveLength(1);
  expect(
    sourceCommentViolations(
      'api.ts',
      '/** @param {string} name */ function api(name: string) {}'
    )
  ).toHaveLength(1);
});
