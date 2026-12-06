import ts from 'typescript';
import { boundedTreeWalk, syntaxChildren } from './bounded-walk';
import { isProductionSource } from './production-source';

export type SqlPerfSource = { readonly path: string; readonly text: string };

const CANONICAL_STATEMENT_RUNNER =
  'pkgs/sql-client-root-shared-ts/src/statements.ts';
const SQL_METHODS = new Set(['query', 'run']);
const SQL_RECEIVER_RE = /(?:^|\.)(?:tx|db|client|sqlclient|sql)$/i;
const LOWER_UPPER_PREDICATE_RE =
  /\b(?:WHERE|AND|OR)\b[^;]*\b(?:LOWER|UPPER)\s*\(/i;
const UNION_ALL_RE = /\bUNION\s+ALL\b/gi;
const CONST_SELECT_RE = /\bSELECT\s+(?:'[^']*'|\d+)/i;

function isLoopNode(node: ts.Node): boolean {
  return (
    ts.isForStatement(node) ||
    ts.isForOfStatement(node) ||
    ts.isForInStatement(node) ||
    ts.isWhileStatement(node) ||
    ts.isDoStatement(node)
  );
}

function isSqlCallArg(arg: ts.Expression | undefined): boolean {
  if (arg === undefined) return false;
  if (
    ts.isTaggedTemplateExpression(arg) &&
    ts.isIdentifier(arg.tag) &&
    arg.tag.text === 'sql'
  ) {
    return true;
  }
  if (ts.isCallExpression(arg) && ts.isIdentifier(arg.expression)) {
    const name = arg.expression.text;
    return (
      name === 'raw' ||
      name === 'unsafe' ||
      name === 'sql' ||
      name.startsWith('emit')
    );
  }
  return false;
}

function isSqlCall(call: ts.CallExpression, file: ts.SourceFile): boolean {
  if (!ts.isPropertyAccessExpression(call.expression)) return false;
  if (!SQL_METHODS.has(call.expression.name.text)) return false;
  if (isSqlCallArg(call.arguments[0])) return true;
  return SQL_RECEIVER_RE.test(call.expression.expression.getText(file));
}

function lineOf(file: ts.SourceFile, node: ts.Node): number {
  return file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
}

function rawOrUnsafeArgText(call: ts.CallExpression): string | null {
  if (!ts.isIdentifier(call.expression)) return null;
  const name = call.expression.text;
  if (name !== 'raw' && name !== 'unsafe') return null;
  const first = call.arguments[0];
  if (first === undefined) return null;
  if (ts.isStringLiteralLike(first)) return first.text;
  return ts.isTemplateExpression(first) ? templateStaticText(first) : null;
}

function sqlTemplateText(node: ts.Node): string | null {
  if (
    ts.isTaggedTemplateExpression(node) &&
    ts.isIdentifier(node.tag) &&
    node.tag.text === 'sql'
  ) {
    return templateStaticText(node.template);
  }
  return ts.isCallExpression(node) ? rawOrUnsafeArgText(node) : null;
}

function templateStaticText(template: ts.TemplateLiteral): string {
  if (ts.isNoSubstitutionTemplateLiteral(template)) return template.text;
  const parts = [template.head.text];
  for (const span of template.templateSpans) {
    parts.push(' $param ', span.literal.text);
  }
  return parts.join('');
}

type SelectFrame = {
  readonly depth: number;
  sawNestedSelect: boolean;
  inWhere: boolean;
};

function trimFramesAbove(stack: SelectFrame[], depth: number): void {
  const count = stack.length;
  for (let i = 0; i < count; i++) {
    const top = stack[stack.length - 1];
    if (top === undefined || top.depth <= depth) return;
    stack.pop();
  }
}

function stepSelectKeyword(
  token: string,
  state: { depth: number; readonly stack: SelectFrame[] }
): boolean {
  const { stack } = state;
  if (token === 'SELECT') {
    const outer = stack[stack.length - 1];
    if (outer !== undefined && state.depth > outer.depth && !outer.inWhere) {
      outer.sawNestedSelect = true;
    }
    stack.push({ depth: state.depth, sawNestedSelect: false, inWhere: false });
    return false;
  }
  const top = stack[stack.length - 1];
  if (top === undefined || top.depth !== state.depth) return false;
  if (token === 'WHERE') top.inWhere = true;
  if (token !== 'FROM') return false;
  stack.pop();
  return top.sawNestedSelect;
}

function stepSelectToken(
  token: string,
  state: { depth: number; readonly stack: SelectFrame[] }
): boolean {
  if (token === '(') {
    state.depth += 1;
    return false;
  }
  if (token === ')') {
    state.depth = Math.max(0, state.depth - 1);
    trimFramesAbove(state.stack, state.depth);
    return false;
  }
  if (token === ';') {
    state.stack.length = 0;
    return false;
  }
  return stepSelectKeyword(token, state);
}

function hasSelectListSubquery(text: string): boolean {
  const tokens = text.match(/\(|\)|\bSELECT\b|\bFROM\b|\bWHERE\b|;/gi);
  if (tokens === null) return false;
  const stack: SelectFrame[] = [];
  const state = { depth: 0, stack };
  for (const rawToken of tokens) {
    if (stepSelectToken(rawToken.toUpperCase(), state)) return true;
  }
  return false;
}

function checkSqlTemplate(
  path: string,
  line: number,
  text: string,
  out: string[]
): void {
  if (LOWER_UPPER_PREDICATE_RE.test(text)) {
    out.push(
      `${path}:${String(line)}: non-sargable LOWER()/UPPER() in SQL predicate breaks B-tree indexes; normalize values on write or filter bounded pages in JS`
    );
  }
  if (hasSelectListSubquery(text)) {
    out.push(
      `${path}:${String(line)}: scalar subquery inside SELECT list runs per outer row; rewrite as a CTE or JOIN`
    );
  }
  const unionMatches = text.match(UNION_ALL_RE);
  if (
    unionMatches !== null &&
    unionMatches.length >= 3 &&
    CONST_SELECT_RE.test(text)
  ) {
    out.push(
      `${path}:${String(line)}: >3-branch constant UNION ALL lookup table in SQL; compute in JS or bind VALUES`
    );
  }
}

type WalkFrame = { readonly node: ts.Node; readonly loopDepth: number };

function childFrames(frame: WalkFrame): readonly WalkFrame[] {
  const nextDepth = ts.isFunctionLike(frame.node)
    ? 0
    : isLoopNode(frame.node)
      ? frame.loopDepth + 1
      : frame.loopDepth;
  return syntaxChildren(frame.node).map((node) => ({
    node,
    loopDepth: nextDepth,
  }));
}

function lintOneSource(source: SqlPerfSource): string[] {
  const normalized = source.path.replaceAll('\\', '/');
  if (!isProductionSource(normalized) || !normalized.includes('/src/')) {
    return [];
  }
  const checkLoops = normalized !== CANONICAL_STATEMENT_RUNNER;
  const file = ts.createSourceFile(
    source.path,
    source.text,
    ts.ScriptTarget.Latest,
    true,
    source.path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const violations: string[] = [];
  boundedTreeWalk<WalkFrame>(
    [{ node: file, loopDepth: 0 }],
    childFrames,
    (frame) => {
      const { node, loopDepth } = frame;
      if (
        checkLoops &&
        loopDepth > 0 &&
        ts.isAwaitExpression(node) &&
        ts.isCallExpression(node.expression) &&
        isSqlCall(node.expression, file)
      ) {
        violations.push(
          `${source.path}:${String(lineOf(file, node))}: await SQL inside loop causes N+1 round trips; batch with VALUES/IN or use @pkgs/sql-root-shared-ts/sql-batches`
        );
      }
      const sqlText = sqlTemplateText(node);
      if (sqlText !== null) {
        checkSqlTemplate(source.path, lineOf(file, node), sqlText, violations);
      }
    }
  );
  return violations;
}

export function sqlPerfViolations(sources: readonly SqlPerfSource[]): string[] {
  const violations: string[] = [];
  for (const source of sources) {
    violations.push(...lintOneSource(source));
  }
  return violations;
}
