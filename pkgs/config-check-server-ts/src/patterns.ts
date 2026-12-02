import ts from 'typescript';
import type { PackageKind } from './package-kind';
import { isComposer } from './package-kind';
import { checkComposerNode } from './pattern-composer';
import { checkJsx } from './pattern-jsx';
import type { Report } from './pattern-shared';
import { checkUiNode } from './pattern-ui';
import { checkLiteral } from './pattern-visual';
import {
  DEEP_WORKSPACE_IMPORT,
  MARGIN_DECLARATION,
  MEDIA_QUERY,
  PLATFORM_IMPORT,
  STYLE_IMPORT,
  SUPPRESSION,
  THIRD_PARTY_UI,
} from './pattern-vocabulary';
import { walkPreorder } from './tree-walk';

export type PatternSource = { readonly path: string; readonly text: string };

export type PatternViolation = {
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly rule: string;
  readonly message: string;
};

const SCRIPT_FILE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const STYLE_FILE = /\.(css|scss|sass|less|styl|pcss)$/;
const MARKUP_FILE = /\.(html|htm|svg)$/;
const RELATIVE_SPECIFIER = /^\.\.?\//;
const MAX_BISECTION_STEPS = 64;

// Declarations that bind a name (the `name` property holds the binding).
type NamedDeclaration =
  | ts.VariableDeclaration
  | ts.ParameterDeclaration
  | ts.FunctionDeclaration
  | ts.FunctionExpression
  | ts.ClassDeclaration
  | ts.ClassExpression
  | ts.TypeAliasDeclaration
  | ts.InterfaceDeclaration
  | ts.EnumDeclaration
  | ts.ModuleDeclaration
  | ts.TypeParameterDeclaration
  | ts.ImportClause
  | ts.ImportSpecifier
  | ts.NamespaceImport
  | ts.ImportEqualsDeclaration
  | ts.BindingElement;

const DECLARATION_TESTS: readonly ((node: ts.Node) => boolean)[] = [
  ts.isVariableDeclaration,
  ts.isParameter,
  ts.isFunctionDeclaration,
  ts.isFunctionExpression,
  ts.isClassDeclaration,
  ts.isClassExpression,
  ts.isTypeAliasDeclaration,
  ts.isInterfaceDeclaration,
  ts.isEnumDeclaration,
  ts.isModuleDeclaration,
  ts.isTypeParameterDeclaration,
  ts.isImportClause,
  ts.isImportSpecifier,
  ts.isNamespaceImport,
  ts.isImportEqualsDeclaration,
  ts.isBindingElement,
];

function isNamedDeclaration(node: ts.Node): node is NamedDeclaration {
  return DECLARATION_TESTS.some((test) => test(node));
}

function scriptKind(path: string): ts.ScriptKind {
  if (/\.(tsx|jsx)$/.test(path)) return ts.ScriptKind.TSX;
  if (/\.(js|mjs|cjs)$/.test(path)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function childNodes(node: ts.Node): readonly ts.Node[] {
  const children: ts.Node[] = [];
  ts.forEachChild(node, (child) => {
    children.push(child);
  });
  return children;
}

function bindingChildren(name: ts.Node): readonly ts.Node[] {
  if (!ts.isObjectBindingPattern(name) && !ts.isArrayBindingPattern(name))
    return [];
  const elements: readonly ts.Node[] = name.elements;
  return elements.filter(ts.isBindingElement).map((element) => element.name);
}

function bindNames(name: ts.Node | undefined, names: Set<string>): void {
  if (name === undefined) return;
  walkPreorder<ts.Node>([name], bindingChildren, (part) => {
    if (ts.isIdentifier(part)) names.add(part.text);
  });
}

function declaredNames(file: ts.SourceFile): ReadonlySet<string> {
  const names = new Set<string>();
  walkPreorder<ts.Node>([file], childNodes, (node) => {
    if (isNamedDeclaration(node)) bindNames(node.name, names);
  });
  return names;
}

function isModuleSpecifier(node: ts.Node): boolean {
  const parent = node.parent;
  return (
    ts.isImportDeclaration(parent) ||
    ts.isExportDeclaration(parent) ||
    ts.isExternalModuleReference(parent) ||
    (ts.isLiteralTypeNode(parent) && ts.isImportTypeNode(parent.parent)) ||
    (ts.isCallExpression(parent) &&
      (parent.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(parent.expression) &&
          parent.expression.text === 'require')))
  );
}

function literalText(node: ts.Node): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    return node.text;
  if (
    ts.isTemplateHead(node) ||
    ts.isTemplateMiddle(node) ||
    ts.isTemplateTail(node)
  )
    return node.text;
  return undefined;
}

function isTypeOnlyImport(specifier: ts.Node): boolean {
  const declaration = specifier.parent;
  return (
    ts.isImportDeclaration(declaration) &&
    declaration.importClause?.isTypeOnly === true
  );
}

function checkImport(specifier: string, at: number, report: Report): void {
  if (STYLE_IMPORT.test(specifier))
    report(at, 'style-import', `stylesheet import \`${specifier}\``);
  if (PLATFORM_IMPORT.test(specifier))
    report(
      at,
      'platform-import',
      `\`${specifier}\` is a platform module; mount and portal through the design system`
    );
  if (THIRD_PARTY_UI.test(specifier))
    report(
      at,
      'third-party-ui',
      `third-party UI, icon, styling or animation library \`${specifier}\``
    );
}

type ScriptScope = {
  readonly source: PatternSource;
  readonly kind: PackageKind;
  readonly declared: ReadonlySet<string>;
  readonly uiSource: boolean;
  readonly report: Report;
};

function checkModuleSpecifier(
  node: ts.Node,
  text: string,
  scope: ScriptScope
): void {
  const { source, kind, report } = scope;
  if (DEEP_WORKSPACE_IMPORT.test(text))
    report(
      node.getStart(),
      'deep-import',
      `\`${text}\` reaches past a package's public entry points`
    );
  if (RELATIVE_SPECIFIER.test(text) && escapesPackage(source.path, text))
    report(
      node.getStart(),
      'deep-import',
      `\`${text}\` leaves the package; import the other package's public entry point`
    );
  if (isComposer(kind) && !isTypeOnlyImport(node))
    checkImport(text, node.getStart(), report);
}

function checkLiteralNode(
  node: ts.Node,
  text: string,
  scope: ScriptScope
): void {
  if (isModuleSpecifier(node)) checkModuleSpecifier(node, text, scope);
  else checkLiteral(node, text, scope.kind, scope.report);
}

function checkScriptNode(node: ts.Node, scope: ScriptScope): void {
  const { kind, declared, report } = scope;
  if (node.kind === ts.SyntaxKind.AnyKeyword)
    report(node.getStart(), 'explicit-any', '`any` switches type checking off');
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))
    checkJsx(node, kind, report);
  const text = literalText(node);
  if (text !== undefined) checkLiteralNode(node, text, scope);
  if (isComposer(kind)) checkComposerNode(node, declared, report);
  if (scope.uiSource) checkUiNode(node, report);
}

function checkScript(
  source: PatternSource,
  kind: PackageKind,
  report: Report
): void {
  const file = ts.createSourceFile(
    source.path,
    source.text,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(source.path)
  );
  const scope: ScriptScope = {
    source,
    kind,
    declared: isComposer(kind) ? declaredNames(file) : new Set<string>(),
    uiSource: kind === 'ui' && source.path.startsWith('src/'),
    report,
  };
  walkPreorder<ts.Node>([file], childNodes, (node) =>
    checkScriptNode(node, scope)
  );
  for (const comment of comments(source.text, scriptKind(source.path)))
    if (SUPPRESSION.test(comment.text))
      report(
        comment.pos,
        'suppression',
        `\`${SUPPRESSION.exec(comment.text)?.[0] ?? ''}\` directive; no check can be switched off`
      );
}

function escapesPackage(path: string, specifier: string): boolean {
  const stack = path.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '.' || part === '') continue;
    if (part === '..') {
      if (stack.length === 0) return true;
      stack.pop();
    } else stack.push(part);
  }
  return false;
}

type Comment = { readonly pos: number; readonly text: string };

function comments(text: string, kind: ts.ScriptKind): readonly Comment[] {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    kind === ts.ScriptKind.TSX
      ? ts.LanguageVariant.JSX
      : ts.LanguageVariant.Standard,
    text
  );
  const out: Comment[] = [];
  let token = scanner.scan();
  // Every token but the end of file spans at least one character, so the
  // scan reaches the end of file within text.length tokens.
  for (
    let index = 0;
    index < text.length && token !== ts.SyntaxKind.EndOfFileToken;
    index++
  ) {
    if (
      token === ts.SyntaxKind.SingleLineCommentTrivia ||
      token === ts.SyntaxKind.MultiLineCommentTrivia
    )
      out.push({ pos: scanner.getTokenStart(), text: scanner.getTokenText() });
    token = scanner.scan();
  }
  return out;
}

function checkStyleFile(
  source: PatternSource,
  kind: PackageKind,
  report: Report
): void {
  if (isComposer(kind)) {
    report(0, 'style-file', 'stylesheet in a composing package');
    return;
  }
  const lines = source.text.split('\n');
  let offset = 0;
  for (const line of lines) {
    if (SUPPRESSION.test(line))
      report(offset, 'suppression', 'suppression directive in a stylesheet');
    if (kind !== 'ui' && MEDIA_QUERY.test(line))
      report(offset, 'media-query', 'media query outside the design system');
    if (kind === 'ui' && MARGIN_DECLARATION.test(line))
      report(
        offset,
        'outer-margin',
        'margin declaration; spacing between siblings is a parent gap'
      );
    offset += line.length + 1;
  }
}

function checkMarkupFile(
  source: PatternSource,
  kind: PackageKind,
  report: Report
): void {
  if (!isComposer(kind)) return;
  const patterns: readonly (readonly [RegExp, string, string])[] = [
    [/<style[\s>]/g, 'style-attribute', '<style> block in markup'],
    [/\sstyle\s*=/g, 'style-attribute', 'inline `style` in markup'],
    [/\sclass\s*=/g, 'style-attribute', '`class` in markup'],
    [
      /<link[^>]+rel\s*=\s*["']?stylesheet/g,
      'style-import',
      'stylesheet link in markup',
    ],
  ];
  for (const [pattern, rule, message] of patterns)
    for (const match of source.text.matchAll(pattern))
      report(match.index, rule, message);
}

export function patternViolations(
  kind: PackageKind,
  sources: readonly PatternSource[]
): readonly PatternViolation[] {
  const out: PatternViolation[] = [];
  for (const source of sources) {
    const starts = lineStarts(source.text);
    const report: Report = (pos, rule, message) => {
      const line = lineOf(starts, pos);
      out.push({
        path: source.path,
        line: line + 1,
        column: pos - (starts[line] ?? 0) + 1,
        rule,
        message,
      });
    };
    if (SCRIPT_FILE.test(source.path)) checkScript(source, kind, report);
    else if (STYLE_FILE.test(source.path)) checkStyleFile(source, kind, report);
    else if (MARKUP_FILE.test(source.path))
      checkMarkupFile(source, kind, report);
  }
  return out;
}

export function isPatternSource(path: string): boolean {
  return (
    SCRIPT_FILE.test(path) || STYLE_FILE.test(path) || MARKUP_FILE.test(path)
  );
}

function lineStarts(text: string): readonly number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++)
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

// Each halving step at least halves the candidate range, so 64 steps cover
// every array length that fits in a JavaScript number.
function lineOf(starts: readonly number[], pos: number): number {
  let low = 0;
  let high = starts.length - 1;
  for (let step = 0; step < MAX_BISECTION_STEPS && low < high; step++) {
    const mid = (low + high + 1) >> 1;
    if ((starts[mid] ?? 0) <= pos) low = mid;
    else high = mid - 1;
  }
  return low;
}
