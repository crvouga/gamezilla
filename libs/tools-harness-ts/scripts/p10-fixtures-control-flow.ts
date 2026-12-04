import type { Fixtures } from './p10-fixture-shape';
import type { P10RuleId } from './p10-rules';

function lines(count: number, line: string): string {
  return Array.from({ length: count }, () => line).join('\n');
}

function branches(count: number): string {
  return Array.from(
    { length: count },
    (_, index) => `if (n === ${index}) return ${index};`
  ).join('\n');
}

export const CONTROL_FLOW_FIXTURES: Pick<
  Record<P10RuleId, Fixtures>,
  | 'P10-1-RECURSION'
  | 'P10-1-COMPLEXITY'
  | 'P10-1-NESTING'
  | 'P10-1-DYNAMIC-CODE'
  | 'P10-1-LABEL'
  | 'P10-2-UNBOUNDED-LOOP'
  | 'P10-4-FUNCTION-LINES'
> = {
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
};
