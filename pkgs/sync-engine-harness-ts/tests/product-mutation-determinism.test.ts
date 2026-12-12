import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const REPO_DIR = join(import.meta.dirname, '../../..');
const PRODUCT_SOURCE_GLOBS = [
  'apps/product*/src/**/*.{ts,tsx}',
  'libs/*/src/**/*.{ts,tsx}',
];
const REGISTRATIONS = ['defineMutation', 'implementMutation'];
const NON_PRODUCT =
  /(?:\/(?:tests?|storybook)\/|\.(?:d|test|spec|stories|example)\.tsx?$|-harness-ts\/)/;
const MAX_FILES = 10_000;
const MAX_NODES_PER_FILE = 100_000;

const AMBIENT_MEMBERS = new Set([
  'Bun.nanoseconds',
  'Bun.randomUUIDv7',
  'Date.now',
  'Math.random',
  'Temporal.Now',
  'crypto.getRandomValues',
  'crypto.randomUUID',
  'performance.now',
  'process.env',
  'process.hrtime',
  'process.uptime',
]);
const AMBIENT_CALLS = new Set([
  'fetch',
  'requestAnimationFrame',
  'setImmediate',
  'setInterval',
  'setTimeout',
]);
const GLOBALS = new Set(['global', 'globalThis', 'self', 'window']);

function memberOf(node: ts.Node): readonly [ts.Expression, string] | undefined {
  if (ts.isPropertyAccessExpression(node))
    return [node.expression, node.name.text];
  if (
    ts.isElementAccessExpression(node) &&
    ts.isStringLiteralLike(node.argumentExpression)
  )
    return [node.expression, node.argumentExpression.text];
  return undefined;
}

function globalName(node: ts.Node): string | undefined {
  if (ts.isIdentifier(node)) return node.text;
  const member = memberOf(node);
  if (member && ts.isIdentifier(member[0]) && GLOBALS.has(member[0].text))
    return member[1];
  return undefined;
}

function ambientMember(node: ts.Node): string | undefined {
  const member = memberOf(node);
  if (!member) return undefined;
  const path = `${globalName(member[0]) ?? ''}.${member[1]}`;
  return AMBIENT_MEMBERS.has(path) ? path : undefined;
}

function ambientCall(node: ts.Node): string | undefined {
  if (!ts.isCallExpression(node) && !ts.isNewExpression(node)) return undefined;
  const name = globalName(node.expression);
  if (name === 'Date' && (ts.isCallExpression(node) || !node.arguments?.length))
    return name;
  return name !== undefined && AMBIENT_CALLS.has(name) ? name : undefined;
}

function inspectSource(path: string, text: string) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const nodes: ts.Node[] = [source];
  const violations: string[] = [];
  let registersMutation = false;
  for (let visited = 0; visited < MAX_NODES_PER_FILE; visited++) {
    const node = nodes.pop();
    if (!node) return { registersMutation, violations };
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      REGISTRATIONS.includes(node.expression.text)
    )
      registersMutation = true;
    const use = ambientMember(node) ?? ambientCall(node);
    if (use) {
      const { line } = source.getLineAndCharacterOfPosition(
        node.getStart(source)
      );
      violations.push(`${path}:${line + 1} uses ${use}`);
    }
    ts.forEachChild(node, (child) => {
      nodes.push(child);
    });
  }
  throw new RangeError(`${path} exceeds the mutation scan's syntax node limit`);
}

function* productSourcePaths(): Iterable<string> {
  for (const pattern of PRODUCT_SOURCE_GLOBS)
    yield* new Bun.Glob(pattern).scanSync({ cwd: REPO_DIR });
}

function recordField(value: unknown, field: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  for (const [key, entry] of Object.entries(value)) {
    if (key === field) return entry;
  }
  return undefined;
}

function isRootInput(input: unknown): input is string {
  return typeof input === 'string' && input.startsWith('$TURBO_ROOT$/');
}

function testInputs(): readonly string[] {
  const text = readFileSync(
    join(REPO_DIR, 'pkgs/sync-engine-harness-ts/turbo.json'),
    'utf8'
  );
  const tasks = recordField(JSON.parse(text), 'tasks');
  const testTask = recordField(tasks, 'test');
  const inputs = recordField(testTask, 'inputs');
  if (tasks === undefined)
    throw new Error('sync harness turbo.json has no tasks');
  if (testTask === undefined)
    throw new Error('sync harness turbo.json has no test task');
  if (!Array.isArray(inputs))
    throw new Error('sync harness test inputs are not a list');
  return inputs.filter(isRootInput);
}

function inputCovers(path: string, inputs: readonly string[]): boolean {
  return inputs.some((input) =>
    new Bun.Glob(input.slice('$TURBO_ROOT$/'.length)).match(path)
  );
}

test('the product mutation scan rejects ambient clock and random reads', () => {
  const audit = inspectSource(
    'mutation.ts',
    [
      'defineMutation({ run: () => Date.now() });',
      "implementMutation(contract, { execute: () => globalThis.Math['random']() });",
    ].join('\n')
  );
  expect(audit.registersMutation).toBe(true);
  expect(audit.violations.sort()).toEqual([
    'mutation.ts:1 uses Date.now',
    'mutation.ts:2 uses Math.random',
  ]);
});

test('the product mutation scan accepts a body using only arguments', () => {
  const audit = inspectSource(
    'mutation.ts',
    'defineMutation({ run: (_ctx, args) => args.amount * 2 });'
  );
  expect(audit).toEqual({ registersMutation: true, violations: [] });
});

test('product modules that define or implement mutations avoid direct ambient reads', () => {
  const violations: string[] = [];
  const uncovered: string[] = [];
  const inputs = testInputs();
  let files = 0;
  let mutationFiles = 0;
  for (const path of productSourcePaths()) {
    files++;
    if (files > MAX_FILES)
      throw new RangeError('Too many product source files');
    if (NON_PRODUCT.test(path)) continue;
    const text = readFileSync(join(REPO_DIR, path), 'utf8');
    if (!REGISTRATIONS.some((name) => text.includes(name))) continue;
    const audit = inspectSource(path, text);
    if (!audit.registersMutation) continue;
    mutationFiles++;
    if (!inputCovers(path, inputs)) uncovered.push(path);
    violations.push(...audit.violations);
  }
  expect(uncovered.sort()).toEqual([]);
  expect(mutationFiles).toBeGreaterThan(0);
  expect(violations.sort()).toEqual([]);
});
