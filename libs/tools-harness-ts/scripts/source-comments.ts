import ts from 'typescript';
import { CAPABILITIES } from './determinism-catalog';
import { isRegisteredLintSuppression } from './p10-policy';
import { walkSyntaxTree } from './source-imports';
import { isStorybookDocumentation } from './storybook-source-comments';

const SOURCE_EXTENSION = /\.[cm]?[jt]sx?$/;
const IO_WALL_DIRECTIVE = new RegExp(
  `^// @io-wall-ok(?: (?:${CAPABILITIES.join('|')}))+$`
);
const WALL_DIRECTIVE = /^\/\/ @(?:api-wall|sql-vendor)-ok$/;
const REGRESSION_ID = /^\/\/ regression: [a-z0-9]+(?:-[a-z0-9]+)*$/;
const REFERENCE = /^\/\/\/ <reference (?:types|lib)="[\w@./-]+" \/>$/;
const PG_OVERLOAD_SUPPRESSION =
  /^\/\/ biome-ignore lint\/suspicious\/noExplicitAny: [^\r\n]+$/;
const OXLINT_DIRECTIVE = /^\/\/ oxlint-disable-next-line [\w-]+\/[\w-]+$/;

export function isSourceModule(path: string): boolean {
  return SOURCE_EXTENSION.test(path) && !path.startsWith('.agents/skills/');
}

type RegressionTest = (id: string) => string | undefined;

type Directive = {
  readonly path: string;
  readonly comment: string;
  readonly regressionTest: RegressionTest;
};

type DirectiveVerdict = (directive: Directive) => boolean | undefined;

const PG_OVERLOAD_PATH = 'pkgs/sql-client-postgres-shared-ts/src/pg-types.ts';
const JEST_DOM_PATH = 'pkgs/bun-test-solid-client-ts/src/jest-dom.d.ts';
const JEST_DOM_DIRECTIVE =
  /^\/\* oxlint-(?:dis|en)able typescript\/consistent-type-definitions, typescript\/no-empty-object-type \*\/$/;
const ICONS_PATH = 'pkgs/ui-root-client-ts/src/icons.ts';
const ICONS_LICENSE = '/*! Microsoft Fluent UI System Icons,';
const REGRESSION_PREFIX = '// regression: ';

const DIRECTIVE_VERDICTS: readonly DirectiveVerdict[] = [
  ({ comment }) =>
    IO_WALL_DIRECTIVE.test(comment) ||
    WALL_DIRECTIVE.test(comment) ||
    REFERENCE.test(comment)
      ? true
      : undefined,
  ({ comment }) =>
    comment === '// @durable-name' || /^\/\* [@#]__PURE__ \*\/$/.test(comment)
      ? true
      : undefined,
  ({ comment, path, regressionTest }) =>
    REGRESSION_ID.test(comment)
      ? regressionTest(comment.slice(REGRESSION_PREFIX.length)) === path
      : undefined,
  ({ comment, path }) =>
    comment === '// @ts-check' ? /\.[cm]?js$/.test(path) : undefined,
  ({ comment, path }) =>
    PG_OVERLOAD_SUPPRESSION.test(comment)
      ? path === PG_OVERLOAD_PATH
      : undefined,
  ({ comment, path }) =>
    OXLINT_DIRECTIVE.test(comment)
      ? isRegisteredLintSuppression(path, comment)
      : undefined,
  ({ comment, path }) => {
    if (!path.endsWith('.tsx')) return undefined;
    if (!comment.startsWith('/* ') || !comment.endsWith(' */'))
      return undefined;
    const inner = `//${comment.slice(2, -3)}`;
    return (
      OXLINT_DIRECTIVE.test(inner) && isRegisteredLintSuppression(path, inner)
    );
  },
  ({ comment, path }) =>
    path === JEST_DOM_PATH ? JEST_DOM_DIRECTIVE.test(comment) : undefined,
  ({ comment, path }) =>
    path === ICONS_PATH ? comment.startsWith(ICONS_LICENSE) : undefined,
];

function isRequiredDirective(
  path: string,
  comment: string,
  regressionTest: RegressionTest
): boolean {
  for (const verdict of DIRECTIVE_VERDICTS) {
    const found = verdict({ path, comment, regressionTest });
    if (found !== undefined) return found;
  }
  return false;
}

type CommentRange = {
  start: number;
  end: number;
  line: number;
  column: number;
};

function isJavaScriptType(path: string, doc: ts.JSDoc): boolean {
  return (
    /\.[cm]?js$/.test(path) &&
    !doc.comment &&
    !!doc.tags?.length &&
    doc.tags.every(
      (tag) =>
        !tag.comment &&
        (ts.isJSDocTypeTag(tag) ||
          ts.isJSDocTypedefTag(tag) ||
          ts.isJSDocParameterTag(tag))
    )
  );
}

function isJsxText(node: ts.Node): boolean {
  return (
    node.kind === ts.SyntaxKind.JsxText ||
    node.kind === ts.SyntaxKind.JsxTextAllWhiteSpaces
  );
}

function isDocumentationLeaf(node: ts.Node): boolean {
  return ts.isJSDoc(node) || isJsxText(node) || ts.isToken(node);
}

function forbiddenComments(
  file: ts.SourceFile,
  regressionTest: RegressionTest
): CommentRange[] {
  const path = file.fileName;
  const text = file.text;
  const forbidden = new Map<number, number>();
  const documentation = new Set<number>();
  function check(start: number, end: number): void {
    if (!isRequiredDirective(path, text.slice(start, end), regressionTest))
      forbidden.set(start, end);
  }
  function recordDocumentation(node: ts.JSDoc): void {
    if (isJavaScriptType(path, node) || isStorybookDocumentation(path, node))
      documentation.add(node.pos);
  }
  function checkTokenComments(node: ts.Node): void {
    ts.forEachTrailingCommentRange(text, node.pos, check);
    ts.forEachLeadingCommentRange(text, node.pos, check);
  }
  walkSyntaxTree(
    file,
    (node) => {
      if (ts.isJSDoc(node)) recordDocumentation(node);
      else if (!isJsxText(node) && ts.isToken(node)) checkTokenComments(node);
    },
    (node) => (isDocumentationLeaf(node) ? [] : node.getChildren(file))
  );
  for (const start of documentation) forbidden.delete(start);
  return [...forbidden]
    .sort(([a], [b]) => a - b)
    .map(([start, end]) => {
      const { line, character } = file.getLineAndCharacterOfPosition(start);
      return { start, end, line: line + 1, column: character + 1 };
    });
}

export function sourceCommentViolations(
  path: string,
  text: string,
  regressionTest: RegressionTest = () => undefined
): string[] {
  if (!isSourceModule(path) || !/\/[/\*]/.test(text)) return [];
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  return forbiddenComments(file, regressionTest).map(
    ({ line, column }) =>
      `${path}:${line}:${column}: Express this comment in code or documentation.`
  );
}
