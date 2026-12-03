import { expect, test } from 'bun:test';
import { analyzeP10 } from './p10-analyze';
import { P10_RULE_IDS, type P10RuleId } from './p10-rules';

type Fixture = {
  readonly name: string;
  readonly path?: string;
  readonly source: string;
  readonly count?: number;
};

type Fixtures = {
  readonly violations: readonly Fixture[];
  readonly allowed: readonly Fixture[];
};

function lines(count: number, line: string): string {
  return Array.from({ length: count }, () => line).join('\n');
}

function branches(count: number): string {
  return Array.from(
    { length: count },
    (_, index) => `if (n === ${index}) return ${index};`
  ).join('\n');
}

const FIXTURES: Record<P10RuleId, Fixtures> = {
  'P10-1-RECURSION': {
    violations: [
      {
        name: 'direct',
        source: 'function walk(n: number): number { return walk(n - 1); }',
      },
      {
        name: 'arrow bound to const',
        source: 'const walk = (n: number): number => walk(n - 1);',
      },
      {
        name: 'mutual',
        source: 'function a(): void { b(); }\nfunction b(): void { a(); }',
        count: 2,
      },
      {
        name: 'through a callback',
        source: 'function walk(items: number[]): void { items.map(walk); }',
      },
      {
        name: 'through a closure inside the function',
        source: 'function walk(): void { setTimeout(() => walk(), 1); }',
      },
      {
        name: 'through this',
        source: 'class T { visit(): void { this.visit(); } }',
      },
      {
        name: 'through an arrow property',
        source: 'class T { visit = (): void => this.visit(); }',
      },
      {
        name: 'a component rendering itself',
        source: 'function Tree() { return <Tree />; }',
      },
      {
        name: 'through a third function',
        source:
          'function a(): void { b(); }\nfunction b(): void { c(); }\nfunction c(): void { a(); }',
        count: 3,
      },
    ],
    allowed: [
      {
        name: 'a call to another function',
        source: 'function a(): void { b(); }\nfunction b(): void {}',
      },
      {
        name: 'a parameter that shadows the function name',
        source: 'function walk(walk: () => void): void { walk(); }',
      },
      {
        name: 'a property with the same name',
        source: 'function walk(o: { walk(): void }): void { o.walk(); }',
      },
      {
        name: 'a local that shadows the outer function',
        source: 'function run(): void { const run = () => 1; run(); }',
      },
    ],
  },
  'P10-1-COMPLEXITY': {
    violations: [
      {
        name: 'eleven paths',
        source: `function f(n: number): number {\n${branches(9)}\nreturn n ? 1 : 2;\n}`,
      },
      {
        name: 'a long logical chain',
        source: `function f(a: boolean): boolean { return ${Array.from({ length: 11 }, () => 'a').join(' && ')}; }`,
      },
      {
        name: 'switch cases',
        source: `function f(n: number): number { switch (n) {\n${Array.from({ length: 11 }, (_, i) => `case ${i}: return ${i};`).join('\n')}\n} return 0; }`,
      },
    ],
    allowed: [
      {
        name: 'ten paths',
        source: `function f(n: number): number {\n${branches(8)}\nreturn n ? 1 : 2;\n}`,
      },
      {
        name: 'a nested callback is counted on its own',
        source: `function f(items: number[]) { return items.map((n) => {\n${branches(9)}\nreturn 0; }); }`,
      },
    ],
  },
  'P10-1-NESTING': {
    violations: [
      {
        name: 'four nested control statements',
        source:
          'function f(a: boolean) { if (a) { for (const x of [1]) { while (a) { if (x) return; } } } }',
      },
      {
        name: 'try and switch nest too',
        source:
          'function f(a: number) { try { switch (a) { case 1: if (a) { if (a > 1) { return; } } } } catch { return; } }',
      },
    ],
    allowed: [
      {
        name: 'three levels',
        source:
          'function f(a: boolean) { if (a) { for (const x of [1]) { if (x) return; } } }',
      },
      {
        name: 'else if does not nest',
        source:
          'function f(a: number) { if (a === 1) { return 1; } else if (a === 2) { return 2; } else if (a === 3) { return 3; } else if (a === 4) { return 4; } return 0; }',
      },
      {
        name: 'a nested function starts again',
        source:
          'function f(a: boolean) { if (a) { if (a) { if (a) { return () => { if (a) { return 1; } return 0; }; } } } }',
      },
    ],
  },
  'P10-1-DYNAMIC-CODE': {
    violations: [
      { name: 'eval', source: 'eval("1");' },
      { name: 'an alias of eval', source: 'const run = eval;\nrun("1");' },
      { name: 'eval passed as a value', source: '[1].map(eval);' },
      { name: 'globalThis.eval', source: 'globalThis.eval("1");' },
      { name: 'window.eval', source: 'window.eval("1");' },
      {
        name: 'a string key on the global object',
        source: 'globalThis["eval"]("1");',
      },
      { name: 'new Function', source: 'new Function("return 1");' },
      { name: 'Function call', source: 'Function("return 1")();' },
      {
        name: 'the constructor of a function',
        source: '(() => 1).constructor("return 1")();',
      },
      { name: 'with', source: 'with ({}) { 1; }' },
      {
        name: 'a string handed to setTimeout',
        source: 'setTimeout("work()", 1);',
      },
      {
        name: 'a template handed to setInterval',
        source: 'setInterval(`work()`, 1);',
      },
      {
        name: 'a computed require in a CommonJS file',
        path: 'hook.cjs',
        source: 'declare const name: string;\nrequire(name);',
      },
      { name: 'require', source: 'const x = require("fs");' },
      {
        name: 'arguments',
        source: 'function f() { return arguments.length; }',
      },
    ],
    allowed: [
      {
        name: 'a function handed to a timer',
        source: 'setTimeout(() => 1, 1);',
      },
      {
        name: 'a local named eval',
        source: 'function f(eval: () => void) { eval(); }',
      },
      {
        name: 'a local window object',
        source: 'const window = { eval: (s: string) => s };\nwindow.eval("1");',
      },
      {
        name: 'a local named require',
        source: 'const require = (n: number) => n;\nrequire(1);',
      },
      {
        name: 'resolving a module path',
        source: 'const path = require.resolve("x");',
      },
      {
        name: 'the Function type',
        source: 'let f: Function | undefined;\nvoid f;',
      },
      {
        name: 'a property called eval',
        source: 'const o = { eval: 1 };\nvoid o.eval;',
      },
      {
        name: 'rest parameters',
        source: 'function f(...args: number[]) { return args.length; }',
      },
    ],
  },
  'P10-1-LABEL': {
    violations: [
      {
        name: 'a label and continue',
        source:
          'outer: for (const a of [1]) { for (const b of [2]) { continue outer; } }',
        count: 2,
      },
      { name: 'a label and break', source: 'done: { break done; }', count: 2 },
    ],
    allowed: [
      {
        name: 'unlabeled jumps',
        source: 'for (const a of [1]) { if (a) continue; break; }',
      },
    ],
  },
  'P10-2-UNBOUNDED-LOOP': {
    violations: [
      {
        name: 'while',
        source: 'function f(a: boolean) { while (a) { a = false; } }',
      },
      {
        name: 'do while',
        source: 'function f(a: boolean) { do { a = false; } while (a); }',
      },
      {
        name: 'for without a header',
        source: 'function f() { for (;;) { return; } }',
      },
      {
        name: 'for without a condition',
        source: 'function f() { for (let i = 0; ; i++) { return i; } }',
      },
      {
        name: 'for that rewrites its counter',
        source:
          'function f(n: number) { for (let i = 0; i < n; i++) { i = 0; } }',
      },
      {
        name: 'for that steps by a variable',
        source:
          'function f(n: number, s: number) { for (let i = 0; i < n; i += s) { } }',
      },
      {
        name: 'for whose condition ignores its counter',
        source: 'function f(n: number) { for (let i = 0; n > 0; i++) { } }',
      },
      {
        name: 'a counter rewritten in a closure',
        source:
          'function f(n: number) { for (let i = 0; i < n; i++) { run(() => { i = 0; }); } }\nfunction run(fn: () => void) { fn(); }',
      },
    ],
    allowed: [
      {
        name: 'a counted for',
        source:
          'function f(n: number) { for (let i = 0; i < n; i++) { void i; } }',
      },
      {
        name: 'a counted for with a compound condition',
        source:
          'function f(n: number, ok: boolean) { for (let i = 0; ok && i < n; i += 2) { void i; } }',
      },
      {
        name: 'a descending for',
        source:
          'function f(n: number) { for (let i = n; i > 0; i--) { void i; } }',
      },
      {
        name: 'for of',
        source:
          'function f(items: number[]) { for (const item of items) { void item; } }',
      },
      {
        name: 'for in',
        source: 'function f(o: object) { for (const key in o) { void key; } }',
      },
    ],
  },
  'P10-4-FUNCTION-LINES': {
    violations: [
      {
        name: 'sixty-one lines',
        source: `function f() {\n${lines(60, 'run();')}\n}`,
      },
      {
        name: 'an arrow callback',
        source: `const f = () => {\n${lines(61, 'run();')}\n};`,
      },
      {
        name: 'a method',
        source: `class T {\n  m() {\n${lines(61, 'run();')}\n  }\n}`,
      },
      {
        name: 'sixty-one statements on one line',
        source: `function f() { ${lines(61, 'run();').replaceAll('\n', ' ')} }`,
      },
      {
        name: 'a long single expression',
        source: `const f = () => [\n${lines(61, '1,')}\n];`,
      },
    ],
    allowed: [
      {
        name: 'sixty lines',
        source: `function f() {\n${lines(58, 'run();')}\n}`,
      },
      {
        name: 'blank lines are not counted',
        source: `function f() {\n${Array.from({ length: 58 }, () => 'run();\n').join('\n')}}`,
      },
    ],
  },
  'P10-6-MODULE-MUTABLE': {
    violations: [
      {
        name: 'let',
        source:
          'let count = 0;\nexport function next() { count += 1; return count; }',
      },
      { name: 'var', source: 'var count = 0;' },
      { name: 'exported let', source: 'export let state = 0;' },
    ],
    allowed: [
      { name: 'const', source: 'const count = 0;\nvoid count;' },
      {
        name: 'a function-local let',
        source: 'export function f() { let n = 0; n += 1; return n; }',
      },
      {
        name: 'an ambient declaration',
        source: 'declare let ambient: number;',
      },
    ],
  },
  'P10-7-EMPTY-CATCH': {
    violations: [
      {
        name: 'catch without a binding',
        source: 'try { run(); } catch {}\nfunction run() {}',
      },
      {
        name: 'catch with a binding',
        source: 'try { run(); } catch (error) {}\nfunction run() {}',
      },
      {
        name: 'an empty arrow handler',
        source: 'Promise.resolve().catch(() => {});',
      },
      {
        name: 'an empty function handler',
        source: 'Promise.resolve().catch(function () {});',
      },
    ],
    allowed: [
      {
        name: 'a handler that returns a failure',
        source:
          'function f() { try { return 1; } catch (error) { return error; } }',
      },
      {
        name: 'a handler that rethrows',
        source:
          'function f() { try { return 1; } catch (error) { throw error; } }',
      },
      {
        name: 'a promise handler that acts',
        source:
          'Promise.resolve().catch((error) => report(error));\nfunction report(error: unknown) { return error; }',
      },
    ],
  },
  'P10-7-TYPE-ASSERTION': {
    violations: [
      { name: 'as', source: 'const a = JSON.parse("1") as number;\nvoid a;' },
      {
        name: 'angle brackets',
        path: 'sample.ts',
        source: 'const a = <number>JSON.parse("1");\nvoid a;',
      },
      {
        name: 'a double assertion through unknown',
        source: 'const a = "x" as unknown as number;\nvoid a;',
      },
      {
        name: 'an assertion on a property',
        source: 'const o = { v: 1 };\nconst a = o.v as 1;\nvoid a;',
      },
    ],
    allowed: [
      { name: 'as const', source: 'const a = [1, 2] as const;\nvoid a;' },
      { name: 'as unknown', source: 'const a = 1 as unknown;\nvoid a;' },
      {
        name: 'satisfies',
        source: 'const a = { v: 1 } satisfies { v: number };\nvoid a;',
      },
    ],
  },
  'P10-7-NON-NULL': {
    violations: [
      {
        name: 'a postfix assertion',
        source:
          'const m = new Map<string, number>();\nconst a = m.get("x")!;\nvoid a;',
      },
      {
        name: 'a member access',
        source:
          'declare const o: { a?: { b: number } };\nconst a = o.a!.b;\nvoid a;',
      },
      {
        name: 'a definite assignment on a variable',
        source: 'let x!: number;\nvoid x;',
      },
      {
        name: 'a definite assignment on a property',
        source: 'class T { x!: number; }',
      },
    ],
    allowed: [
      {
        name: 'a narrowing check',
        source:
          'declare const o: { a?: number };\nconst a = o.a ?? 0;\nvoid a;',
      },
      {
        name: 'a not-equal comparison',
        source: 'declare const a: number;\nconst b = a !== 1;\nvoid b;',
      },
      {
        name: 'logical negation',
        source: 'declare const a: boolean;\nconst b = !a;\nvoid b;',
      },
    ],
  },
  'P10-7-ANY': {
    violations: [
      { name: 'a variable', source: 'declare const a: any;\nvoid a;' },
      {
        name: 'a type argument',
        source: 'declare const a: Array<any>;\nvoid a;',
      },
      {
        name: 'a rest parameter',
        source: 'export type F = (...args: any[]) => unknown;',
      },
    ],
    allowed: [
      { name: 'unknown', source: 'declare const a: unknown;\nvoid a;' },
      {
        name: 'a name that contains any',
        source: 'declare const anyone: number;\nvoid anyone;',
      },
    ],
  },
  'P10-8-PROTOTYPE-MUTATION': {
    violations: [
      {
        name: 'a prototype member',
        source: 'function F() {}\nF.prototype.x = 1;',
      },
      {
        name: 'the prototype itself',
        source: 'function F() {}\nF.prototype = {};',
      },
      {
        name: 'a built-in prototype',
        source: 'Array.prototype.last = function () { return 1; };',
      },
      { name: 'setPrototypeOf', source: 'Object.setPrototypeOf({}, null);' },
      {
        name: 'defineProperty on a prototype',
        source: 'Object.defineProperty(Array.prototype, "x", { value: 1 });',
      },
      {
        name: 'defineProperties on a prototype',
        source: 'Object.defineProperties(Array.prototype, {});',
      },
      {
        name: '__proto__',
        source: 'declare const o: { __proto__: object };\no.__proto__ = {};',
      },
      {
        name: 'an element access on a prototype',
        source: 'Array.prototype["x"] = 1;',
      },
    ],
    allowed: [
      {
        name: 'reading a prototype',
        source: 'const p = Array.prototype.slice;\nvoid p;',
      },
      {
        name: 'defineProperty on an instance',
        source: 'const o = {};\nObject.defineProperty(o, "x", { value: 1 });',
      },
      {
        name: 'assigning a plain property',
        source: 'const o = { x: 1 };\no.x = 2;',
      },
    ],
  },
};

function found(
  rule: P10RuleId,
  source: string,
  path: string | undefined = 'sample.tsx'
): number {
  return analyzeP10(path, source).filter((finding) => finding.rule === rule)
    .length;
}

test('every rule has fixtures that must fail and fixtures that must pass', () => {
  expect(Object.keys(FIXTURES).sort()).toEqual([...P10_RULE_IDS].sort());
  for (const rule of P10_RULE_IDS) {
    expect(FIXTURES[rule].violations.length).toBeGreaterThanOrEqual(2);
    expect(FIXTURES[rule].allowed.length).toBeGreaterThanOrEqual(1);
  }
});

for (const rule of P10_RULE_IDS) {
  for (const fixture of FIXTURES[rule].violations) {
    test(`${rule} rejects ${fixture.name}`, () => {
      expect(found(rule, fixture.source, fixture.path)).toBe(
        fixture.count ?? 1
      );
    });
  }
  for (const fixture of FIXTURES[rule].allowed) {
    test(`${rule} accepts ${fixture.name}`, () => {
      expect(found(rule, fixture.source, fixture.path)).toBe(0);
    });
  }
}

test('declaration files are analyzed like any other source', () => {
  expect(found('P10-7-ANY', 'export type A = any;', 'types.d.ts')).toBe(1);
});

test('findings carry the line they start on, in source order', () => {
  const source = 'const a = 1;\n\nlabel: for (;;) { break label; }';
  const lines = analyzeP10('x.ts', source).map((finding) => finding.line);
  expect(lines).toEqual([...lines].sort((a, b) => a - b));
  expect(lines[0]).toBe(3);
});

test('a source that cannot be parsed into a function still analyzes', () => {
  expect(() => analyzeP10('broken.ts', 'function (')).not.toThrow();
});

test('analysis is deterministic', () => {
  const source = FIXTURES['P10-1-RECURSION'].violations
    .map((fixture) => fixture.source)
    .join('\n');
  expect(analyzeP10('x.tsx', source)).toEqual(analyzeP10('x.tsx', source));
});
