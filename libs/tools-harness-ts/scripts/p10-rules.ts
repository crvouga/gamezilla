export const P10_THRESHOLDS = {
  maxCyclomaticComplexity: 10,
  maxNestingDepth: 3,
  maxFunctionLines: 60,
} as const;

export const P10_RULE_IDS = [
  'P10-1-RECURSION',
  'P10-1-COMPLEXITY',
  'P10-1-NESTING',
  'P10-1-DYNAMIC-CODE',
  'P10-1-LABEL',
  'P10-2-UNBOUNDED-LOOP',
  'P10-2-FOR-IN',
  'P10-4-FUNCTION-LINES',
  'P10-6-MODULE-MUTABLE',
  'P10-6-EXPORT-STAR',
  'P10-7-EMPTY-CATCH',
  'P10-7-TYPE-ASSERTION',
  'P10-7-NON-NULL',
  'P10-7-ANY',
  'P10-7-UNSAFE-PREDICATE',
  'P10-8-PROTOTYPE-MUTATION',
  'P10-8-ENUM',
  'P10-8-NAMESPACE',
] as const;

export type P10RuleId = (typeof P10_RULE_IDS)[number];

export type P10Finding = {
  readonly rule: P10RuleId;
  readonly line: number;
  readonly message: string;
};

export type P10Assurance = 'proof' | 'approximation';

export type P10Rule = {
  readonly id: P10RuleId;
  readonly rule: number;
  readonly title: string;
  readonly violation: string;
  readonly remedy: string;
  readonly assurance: P10Assurance;
  readonly limits: string;
};

type RuleFields = readonly [
  id: P10RuleId,
  rule: number,
  title: string,
  violation: string,
  remedy: string,
  assurance: P10Assurance,
  limits: string,
];

function rule(fields: RuleFields): P10Rule {
  const [id, number, title, violation, remedy, assurance, limits] = fields;
  return { id, rule: number, title, violation, remedy, assurance, limits };
}

export const P10_RULES: readonly P10Rule[] = [
  rule([
    'P10-1-RECURSION',
    1,
    'No recursion',
    'A function that can reach itself through named bindings of its module: direct calls, mutual calls, `this.method()` cycles, or a reference passed as a value (`items.map(walk)`).',
    'Walk the structure with `boundedWalk` from @pkgs/async-root-shared-ts/bounded-iteration, or rewrite as a loop over an explicit stack with a stated limit.',
    'approximation',
    'Cross-module recursion needs an import cycle, which Biome noImportCycles already rejects. Recursion through function values stored in objects, parameters or dispatch tables is not resolved.',
  ]),
  rule([
    'P10-1-COMPLEXITY',
    1,
    'Cyclomatic complexity at most 10',
    'A function whose McCabe complexity exceeds 10: one plus each if, loop, case, catch, conditional expression, `&&`, `||` and `??` in its own body.',
    'Extract cohesive pure helpers, or replace branching on a closed union with a lookup table.',
    'proof',
    'Counted syntactically per function; a nested function is counted on its own.',
  ]),
  rule([
    'P10-1-NESTING',
    1,
    'Control-flow nesting depth at most 3',
    'An if, loop, switch or try statement nested inside three other control statements of the same function. `else if` does not add depth.',
    'Return early, extract the inner block into a named function, or flatten with a lookup.',
    'proof',
    'Counted syntactically per function; a nested function starts again at depth zero.',
  ]),
  rule([
    'P10-1-DYNAMIC-CODE',
    1,
    'No dynamic code execution or opaque control flow',
    '`eval`, `Function(...)` and `new Function(...)`, `with`, a string handed to `setTimeout` or `setInterval`, `require(...)`, and `arguments`.',
    'Write the code that runs, pass a function value, and use ES module imports and rest parameters.',
    'approximation',
    'Aliasing `eval` through a variable is rejected by name only; `globalThis["ev" + "al"]` is rejected by the computed global access rule of the type-aware lint.',
  ]),
  rule([
    'P10-1-LABEL',
    1,
    'No labeled statements',
    'A labeled statement, `break label` or `continue label`.',
    'Extract the inner loop into a function that returns.',
    'proof',
    'Complete: labels are syntax.',
  ]),
  rule([
    'P10-2-UNBOUNDED-LOOP',
    2,
    'Every loop has a mechanically recognizable bound',
    '`while`, `do … while`, `for (;;)` and a `for` whose counter is not initialized, compared and stepped by a constant in its header, or is assigned in its body.',
    'Iterate a finite collection with `for … of`, a counted `for`, or the bounded primitives in @pkgs/async-root-shared-ts/bounded-iteration.',
    'approximation',
    'The collection or constant limit itself is not proven finite; payload and collection capacity limits are Rule 3.',
  ]),
  rule([
    'P10-2-FOR-IN',
    2,
    'No for-in prototype traversal',
    'A `for (const k in obj)` loop walks inherited enumerable properties along the prototype chain.',
    'Iterate `Object.keys(obj)` or `Object.entries(obj)` with `for … of`.',
    'proof',
    'Complete: `for … in` is syntax.',
  ]),
  rule([
    'P10-4-FUNCTION-LINES',
    4,
    'At most 60 lines per function',
    'A function, method, arrow function, callback or component spanning more than 60 non-blank lines of formatted source.',
    'Split into cohesive units with a single level of abstraction each.',
    'proof',
    'Lines are counted after the repository formatter, so compressed formatting cannot hide length. Artificial fragmentation is bounded only by complexity and per-file limits.',
  ]),
  rule([
    'P10-6-MODULE-MUTABLE',
    6,
    'No module-level mutable bindings',
    'A `let` or `var` at the top level of a module.',
    'Hold mutable state in an object created by a factory the composition root owns, or derive the value.',
    'proof',
    'Mutable state reachable through a module-level `const` container is not detected.',
  ]),
  rule([
    'P10-6-EXPORT-STAR',
    6,
    'No wildcard re-exports',
    'An `export * from ...` statement obscures the module export surface and drags transitive symbols into callers.',
    'List explicit named exports so every public symbol is visible at the boundary.',
    'proof',
    'Complete: wildcard re-exports are syntax.',
  ]),
  rule([
    'P10-7-EMPTY-CATCH',
    7,
    'Failures are handled, never swallowed',
    'A `catch` block with no statements, or `.catch()` given a function with an empty body.',
    'Return a typed failure, record it through the logger port, or rethrow with context.',
    'approximation',
    'A handler that does something meaningless is not detected; the type-aware lint covers floating promises.',
  ]),
  rule([
    'P10-7-TYPE-ASSERTION',
    7,
    'No unchecked type assertions',
    'An `as T` or `<T>` assertion other than `as const` and `as unknown`.',
    'Validate at the boundary with a schema or guard that returns the narrowed type.',
    'proof',
    'Constant-boolean and unused-parameter type predicates are rejected by P10-7-UNSAFE-PREDICATE; full runtime soundness of arbitrary user predicates is not verified.',
  ]),
  rule([
    'P10-7-NON-NULL',
    7,
    'No non-null assertions',
    'A postfix `!` expression or a definite-assignment `!:` declaration.',
    'Narrow with a check, or make the type say the value exists.',
    'proof',
    'Complete: non-null assertions are syntax.',
  ]),
  rule([
    'P10-7-ANY',
    7,
    'No explicit any',
    'The `any` type keyword.',
    'Use `unknown` and narrow, or a precise type.',
    'proof',
    'Implicit any is rejected by `strict`.',
  ]),
  rule([
    'P10-7-UNSAFE-PREDICATE',
    7,
    'No unsafe type predicates',
    'A user-defined type predicate returning a constant boolean literal or never inspecting its narrowed parameter.',
    'Check the value with a runtime guard or schema before narrowing, or narrow only to `unknown`.',
    'approximation',
    'Arbitrary multi-statement predicates that reference the parameter without validating every field are not proven sound.',
  ]),
  rule([
    'P10-8-PROTOTYPE-MUTATION',
    8,
    'No monkey patching or prototype mutation',
    'Assigning to a member of `.prototype` or `__proto__`, and calls of `Object.setPrototypeOf`, `Object.defineProperty` and `Object.defineProperties` on a prototype.',
    'Wrap the capability behind an injected port, or use the audited test seam.',
    'approximation',
    'Mutation through an aliased prototype reference is not followed.',
  ]),
  rule([
    'P10-8-ENUM',
    8,
    'No TypeScript enums',
    'A TypeScript `enum` emits non-erasable runtime code and permits unsafe numeric assignability.',
    'Use an `as const` object and a union of its literal values.',
    'proof',
    'Complete: `enum` declarations are syntax.',
  ]),
  rule([
    'P10-8-NAMESPACE',
    8,
    'No TypeScript namespaces',
    'A `namespace` declaration merges across scopes and emits hidden IIFE wrappers.',
    'Organize symbols into ES modules with explicit imports and exports.',
    'proof',
    'Ambient declarations inside `.d.ts` files are permitted for third-party type augmentation.',
  ]),
];

export function p10Rule(id: P10RuleId): P10Rule {
  const found = P10_RULES.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`unknown Power of 10 rule ${id}`);
  return found;
}
