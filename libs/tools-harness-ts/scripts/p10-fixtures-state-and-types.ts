import type { Fixtures } from './p10-fixture-shape';
import type { P10RuleId } from './p10-rules';

export const STATE_AND_TYPE_FIXTURES: Pick<
  Record<P10RuleId, Fixtures>,
  | 'P10-2-FOR-IN'
  | 'P10-6-MODULE-MUTABLE'
  | 'P10-6-EXPORT-STAR'
  | 'P10-7-EMPTY-CATCH'
  | 'P10-7-TYPE-ASSERTION'
  | 'P10-7-NON-NULL'
  | 'P10-7-ANY'
  | 'P10-7-UNSAFE-PREDICATE'
  | 'P10-8-PROTOTYPE-MUTATION'
  | 'P10-8-ENUM'
  | 'P10-8-NAMESPACE'
> = {
  'P10-2-FOR-IN': {
    violations: [
      {
        name: 'for-in over object',
        source:
          'function f(o: Record<string, number>) { for (const k in o) void k; }',
      },
      {
        name: 'for-in with let binding',
        source:
          'function f(o: Record<string, number>) { for (let k in o) void k; }',
      },
    ],
    allowed: [
      {
        name: 'for-of over Object.keys',
        source:
          'function f(o: Record<string, number>) { for (const k of Object.keys(o)) void k; }',
      },
    ],
  },
  'P10-6-EXPORT-STAR': {
    violations: [
      { name: 'export star', source: "export * from './a';" },
      { name: 'export type star', source: "export type * from './a';" },
    ],
    allowed: [
      { name: 'named export', source: "export { a } from './a';" },
      { name: 'namespace re-export', source: "export * as a from './a';" },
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
  'P10-7-UNSAFE-PREDICATE': {
    violations: [
      {
        name: 'arrow returning constant true',
        source: 'const isStr = (v: unknown): v is string => true;',
      },
      {
        name: 'function returning constant false',
        source: 'function isNum(v: unknown): v is number { return false; }',
      },
      {
        name: 'predicate ignoring its parameter',
        source:
          'function isStr(v: unknown, other: unknown): v is string { return typeof other === "string"; }',
      },
    ],
    allowed: [
      {
        name: 'runtime typeof check on parameter',
        source:
          'const isStr = (v: unknown): v is string => typeof v === "string";',
      },
      {
        name: 'predicate narrowing to unknown',
        source:
          'export function acceptAny(_v: unknown): _v is unknown { return true; }',
      },
      {
        name: 'object property check on parameter',
        source:
          'function hasA(v: unknown): v is { a: string } { return typeof v === "object" && v !== null && "a" in v; }',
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
  'P10-8-ENUM': {
    violations: [
      { name: 'numeric enum', source: 'enum Color { Red, Blue }' },
      { name: 'const enum', source: 'export const enum Mode { A = "a" }' },
    ],
    allowed: [
      {
        name: 'as const object union',
        source: 'export const Color = { Red: "red" } as const;',
      },
    ],
  },
  'P10-8-NAMESPACE': {
    violations: [
      {
        name: 'runtime namespace',
        source: 'namespace Foo { export const x = 1; }',
      },
      {
        name: 'exported namespace',
        source: 'export namespace Bar { export type T = string; }',
      },
    ],
    allowed: [
      {
        name: 'ambient namespace in declaration file',
        path: 'types.d.ts',
        source: 'declare namespace GlobalPkg { export interface Config {} }',
      },
    ],
  },
};
