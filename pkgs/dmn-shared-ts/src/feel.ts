export type FeelValue = string | number | boolean | null;

export type CompareOp = '<' | '<=' | '>' | '>=';

export type UnaryTest =
  | { readonly kind: 'any' }
  | { readonly kind: 'equal'; readonly value: FeelValue }
  | { readonly kind: 'compare'; readonly op: CompareOp; readonly value: number }
  | {
      readonly kind: 'interval';
      readonly low: number;
      readonly high: number;
      readonly lowClosed: boolean;
      readonly highClosed: boolean;
    }
  | { readonly kind: 'or'; readonly tests: readonly UnaryTest[] }
  | { readonly kind: 'not'; readonly tests: readonly UnaryTest[] };

export type FeelResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

type Scanner = { readonly text: string; pos: number };

class FeelSyntaxError extends Error {}

const SPACE_RUN = /\s*/y;
const NUMBER = /-?[0-9]+(\.[0-9]+)?/y;
const KEYWORD = /(true|false|null)(?![A-Za-z0-9_.])/y;

export function parseUnaryTests(text: string): FeelResult<UnaryTest> {
  return attempt(text, (s) => {
    if (s.text.trim() === '-') {
      s.pos = s.text.length;
      return { kind: 'any' };
    }
    skipSpace(s);
    if (/^not\s*\(/.test(s.text.slice(s.pos))) {
      s.pos = s.text.indexOf('(', s.pos) + 1;
      const inner = readDisjunction(s);
      skipSpace(s);
      expectChar(s, ')');
      return { kind: 'not', tests: inner };
    }
    const tests = readDisjunction(s);
    return tests.length === 1 && tests[0] !== undefined
      ? tests[0]
      : { kind: 'or', tests };
  });
}

export function parseLiteral(text: string): FeelResult<FeelValue> {
  return attempt(text, (s) => {
    skipSpace(s);
    return readLiteral(s);
  });
}

export function matches(test: UnaryTest, value: FeelValue): boolean {
  return foldTree(test, testChildren, (node, outcomes) =>
    matchOutcome(node, value, outcomes)
  );
}

export function leafTests(test: UnaryTest): UnaryTest[] {
  const leaves: UnaryTest[] = [];
  walkTree([test], testChildren, (node) => {
    if (!isCombinator(node)) leaves.push(node);
  });
  return leaves;
}

export function numericEndpoints(test: UnaryTest): number[] {
  return leafTests(test).flatMap(leafEndpoints);
}

export function equalityLiterals(test: UnaryTest): FeelValue[] {
  return leafTests(test).flatMap((leaf) =>
    leaf.kind === 'equal' ? [leaf.value] : []
  );
}

export function usesOrder(test: UnaryTest): boolean {
  return leafTests(test).some(
    (leaf) => leaf.kind === 'compare' || leaf.kind === 'interval'
  );
}

export function renderFeelValue(value: FeelValue): string {
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
}

function attempt<T>(text: string, read: (s: Scanner) => T): FeelResult<T> {
  const s: Scanner = { text, pos: 0 };
  try {
    const value = read(s);
    skipSpace(s);
    if (s.pos < s.text.length) {
      throw new FeelSyntaxError(`unexpected "${s.text.slice(s.pos)}"`);
    }
    return { ok: true, value };
  } catch (cause) {
    if (!(cause instanceof FeelSyntaxError)) throw cause;
    return {
      ok: false,
      error: `FEEL ${JSON.stringify(text)}: ${cause.message}`,
    };
  }
}

function testChildren(test: UnaryTest): readonly UnaryTest[] {
  return test.kind === 'or' || test.kind === 'not' ? test.tests : [];
}

function isCombinator(test: UnaryTest): boolean {
  return test.kind === 'or' || test.kind === 'not';
}

function matchOutcome(
  test: UnaryTest,
  value: FeelValue,
  outcomes: readonly boolean[]
): boolean {
  switch (test.kind) {
    case 'any':
      return true;
    case 'equal':
      return test.value === value;
    case 'compare':
      return typeof value === 'number' && compare(value, test.op, test.value);
    case 'interval':
      return typeof value === 'number' && inInterval(test, value);
    case 'or':
      return outcomes.some((outcome) => outcome);
    case 'not':
      return !outcomes.some((outcome) => outcome);
    default:
      return false;
  }
}

function leafEndpoints(test: UnaryTest): number[] {
  switch (test.kind) {
    case 'equal':
      return typeof test.value === 'number' ? [test.value] : [];
    case 'compare':
      return [test.value];
    case 'interval':
      return [test.low, test.high];
    default:
      return [];
  }
}

function compare(a: number, op: CompareOp, b: number): boolean {
  if (op === '<') return a < b;
  if (op === '<=') return a <= b;
  if (op === '>') return a > b;
  return a >= b;
}

function inInterval(
  test: Extract<UnaryTest, { kind: 'interval' }>,
  value: number
): boolean {
  const aboveLow = test.lowClosed ? value >= test.low : value > test.low;
  const belowHigh = test.highClosed ? value <= test.high : value < test.high;
  return aboveLow && belowHigh;
}

function skipSpace(s: Scanner): void {
  SPACE_RUN.lastIndex = s.pos;
  s.pos += SPACE_RUN.exec(s.text)?.[0].length ?? 0;
}

function expectChar(s: Scanner, ch: string): void {
  if (s.text[s.pos] !== ch) {
    throw new FeelSyntaxError(`expected "${ch}" at ${String(s.pos + 1)}`);
  }
  s.pos += 1;
}

function readDisjunction(s: Scanner): UnaryTest[] {
  const tests = [readSimple(s)];
  for (let alternatives = 0; alternatives < s.text.length; alternatives += 1) {
    const next = readAlternative(s);
    if (next === null) return tests;
    tests.push(next);
  }
  throw new FeelSyntaxError('the list of tests does not end');
}

function readAlternative(s: Scanner): UnaryTest | null {
  skipSpace(s);
  if (s.text[s.pos] !== ',') return null;
  s.pos += 1;
  return readSimple(s);
}

function readSimple(s: Scanner): UnaryTest {
  skipSpace(s);
  const ch = s.text[s.pos];
  if (ch === '[' || ch === '(' || ch === ']') return readInterval(s);
  if (ch === '<' || ch === '>') {
    const op: CompareOp = s.text[s.pos + 1] === '=' ? `${ch}=` : ch;
    s.pos += op.length;
    skipSpace(s);
    return { kind: 'compare', op, value: readNumber(s) };
  }
  if (ch === '=') {
    s.pos += 1;
    skipSpace(s);
  }
  return { kind: 'equal', value: readLiteral(s) };
}

function readInterval(s: Scanner): UnaryTest {
  const lowClosed = s.text[s.pos] === '[';
  s.pos += 1;
  skipSpace(s);
  const low = readNumber(s);
  skipSpace(s);
  if (!s.text.startsWith('..', s.pos)) {
    throw new FeelSyntaxError(`expected ".." at ${String(s.pos + 1)}`);
  }
  s.pos += 2;
  skipSpace(s);
  const high = readNumber(s);
  skipSpace(s);
  const end = s.text[s.pos];
  if (end !== ']' && end !== ')' && end !== '[') {
    throw new FeelSyntaxError(`expected the end of an interval`);
  }
  s.pos += 1;
  if (low > high) {
    throw new FeelSyntaxError(
      `interval ${String(low)}..${String(high)} is empty`
    );
  }
  return { kind: 'interval', low, high, lowClosed, highClosed: end === ']' };
}

function readNumber(s: Scanner): number {
  NUMBER.lastIndex = s.pos;
  const match = NUMBER.exec(s.text);
  if (match === null) {
    throw new FeelSyntaxError(`expected a number at ${String(s.pos + 1)}`);
  }
  s.pos += match[0].length;
  return Number(match[0]);
}

function readLiteral(s: Scanner): FeelValue {
  const ch = s.text[s.pos];
  if (ch === '"') return readString(s);
  KEYWORD.lastIndex = s.pos;
  const keyword = KEYWORD.exec(s.text);
  if (keyword !== null) {
    s.pos += keyword[0].length;
    if (keyword[0] === 'null') return null;
    return keyword[0] === 'true';
  }
  if (ch === '-' || (ch !== undefined && ch >= '0' && ch <= '9')) {
    return readNumber(s);
  }
  throw new FeelSyntaxError(
    ch === undefined
      ? 'expected a value'
      : `expected a value at ${String(s.pos + 1)}`
  );
}

const ESCAPES: Readonly<Record<string, string>> = {
  '"': '"',
  '\\': '\\',
  n: '\n',
  t: '\t',
  r: '\r',
};

function readString(s: Scanner): string {
  let out = '';
  let escaping = false;
  for (let i = s.pos + 1; i < s.text.length; i += 1) {
    const ch = s.text[i] ?? '';
    if (escaping) {
      out += readEscape(ch, i);
      escaping = false;
    } else if (ch === '"') {
      s.pos = i + 1;
      return out;
    } else if (ch === '\\') escaping = true;
    else out += ch;
  }
  if (escaping) {
    throw new FeelSyntaxError(`unknown escape at ${String(s.text.length)}`);
  }
  throw new FeelSyntaxError('the string is not closed');
}

function readEscape(ch: string, at: number): string {
  const escaped = ESCAPES[ch];
  if (escaped === undefined) {
    throw new FeelSyntaxError(`unknown escape at ${String(at)}`);
  }
  return escaped;
}

const TREE_NODE_LIMIT = 10_000_000;

export function walkTree<Node>(
  roots: readonly Node[],
  childrenOf: (node: Node) => readonly Node[],
  visit: (node: Node) => void
): void {
  const pending: Node[] = [...roots].reverse();
  for (
    let visited = 0;
    visited < TREE_NODE_LIMIT && pending.length > 0;
    visited += 1
  ) {
    const next = pending.pop();
    if (next === undefined) {
      throw new Error('expected a pending tree node to be present');
    }
    visit(next);
    for (const child of [...childrenOf(next)].reverse()) pending.push(child);
  }
  if (pending.length > 0) {
    throw new RangeError(
      `the tree has more than ${String(TREE_NODE_LIMIT)} nodes`
    );
  }
}

function foldedResult<Node, Result>(
  results: ReadonlyMap<Node, Result>,
  node: Node
): Result {
  const result = results.get(node);
  if (result === undefined) {
    throw new Error('expected a folded tree result to be present');
  }
  return result;
}

export function foldTree<Node, Result>(
  root: Node,
  childrenOf: (node: Node) => readonly Node[],
  combine: (node: Node, childResults: readonly Result[]) => Result
): Result {
  const preorder: Node[] = [];
  walkTree([root], childrenOf, (node) => {
    preorder.push(node);
  });
  const results = new Map<Node, Result>();
  for (const node of preorder.reverse()) {
    const childResults = childrenOf(node).map((child) =>
      foldedResult(results, child)
    );
    results.set(node, combine(node, childResults));
  }
  return foldedResult(results, root);
}
