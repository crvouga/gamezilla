import ts from 'typescript';
import { unwindBounded, walkSyntax } from './bounded-walk';
import { unwrap } from './determinism-path-resolver';

export const INTL_FORMATTER_HELPER =
  'pkgs/intl-format-client-ts/src/intl-format.ts';

const FORMATTERS: ReadonlySet<string> = new Set([
  'Collator',
  'DateTimeFormat',
  'DisplayNames',
  'DurationFormat',
  'ListFormat',
  'NumberFormat',
  'PluralRules',
  'RelativeTimeFormat',
  'Segmenter',
]);

export type IntlFormatterException = {
  readonly path: string;
  readonly reason: string;
};

export const INTL_FORMATTER_EXCEPTIONS: readonly IntlFormatterException[] = [
  {
    path: 'libs/profile-client-ts/src/social-activity-timeline.ts',
    reason:
      'keeps its own bounded per-locale cache; move it onto the helper when the timeline is next changed',
  },
  {
    path: 'libs/runtime-harness-ts/src/billing-gestures.ts',
    reason:
      'test harness that formats a price once per journey step; it has no client UI dependency to reach the helper',
  },
  {
    path: 'pkgs/permissions-shared-ts/src/quota-window.ts',
    reason:
      'zero-dependency isomorphic package; it already keeps one formatter per time zone',
  },
];

function isIntlReceiver(node: ts.Expression): boolean {
  const inner = unwrap(node);
  if (ts.isIdentifier(inner)) return inner.text === 'Intl';
  return (
    ts.isPropertyAccessExpression(inner) &&
    inner.name.text === 'Intl' &&
    ts.isIdentifier(inner.expression) &&
    inner.expression.text === 'globalThis'
  );
}

function formatterName(
  node: ts.NewExpression | ts.CallExpression
): string | undefined {
  const callee = unwrap(node.expression);
  if (!ts.isPropertyAccessExpression(callee)) return undefined;
  if (!isIntlReceiver(callee.expression)) return undefined;
  return FORMATTERS.has(callee.name.text) ? callee.name.text : undefined;
}

function runsPerCall(node: ts.Node): boolean {
  if (ts.isFunctionLike(node)) return true;
  return (
    ts.isPropertyDeclaration(node) &&
    !node.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword)
  );
}

function insideFunction(node: ts.Node): boolean {
  const outermost = unwindBounded(node, (current) =>
    current.parent === undefined || runsPerCall(current.parent)
      ? undefined
      : current.parent
  );
  return outermost.parent !== undefined;
}

function constructionsInFunctions(
  path: string,
  text: string
): readonly { readonly line: number; readonly name: string }[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const found: { line: number; name: string }[] = [];
  walkSyntax(source, (node) => {
    if (!ts.isNewExpression(node) && !ts.isCallExpression(node)) return;
    const name = formatterName(node);
    if (name !== undefined && insideFunction(node))
      found.push({
        line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
        name,
      });
  });
  return found;
}

function message(path: string, line: number, name: string): string {
  return `${path}:${line}: constructs Intl.${name} inside a function — each call builds a new formatter (locale data, then garbage), and per render or per row that stalls the main thread. Use the cached helpers in @pkgs/intl-format-client-ts/intl-format (dateTimeFormat, numberFormat, pluralRules, collator, relativeTimeFormat, listFormat), which reuse one formatter per locale and options, or hoist a fixed-locale formatter to module scope`;
}

export function intlFormatterViolations(
  files: readonly { readonly path: string; readonly text: string }[],
  exceptions: readonly IntlFormatterException[] = INTL_FORMATTER_EXCEPTIONS
): readonly string[] {
  const out: string[] = [];
  for (const file of files) {
    if (file.path === INTL_FORMATTER_HELPER || !file.text.includes('Intl'))
      continue;
    const found = constructionsInFunctions(file.path, file.text);
    const excepted = exceptions.some((entry) => entry.path === file.path);
    if (excepted && found.length === 0)
      out.push(
        `${file.path}: stale Intl formatter exception — the file no longer constructs a formatter in a function; remove it from INTL_FORMATTER_EXCEPTIONS in libs/tools-harness-ts/scripts/intl-formatters.ts`
      );
    if (excepted) continue;
    for (const { line, name } of found)
      out.push(message(file.path, line, name));
  }
  return out;
}
