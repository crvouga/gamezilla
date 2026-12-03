import ts from 'typescript';
import { CAPABILITIES } from './determinism-catalog';
import { isRegisteredLintSuppression } from './p10-policy';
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

function isRequiredDirective(
  path: string,
  comment: string,
  regressionTest: RegressionTest
): boolean {
  if (
    IO_WALL_DIRECTIVE.test(comment) ||
    WALL_DIRECTIVE.test(comment) ||
    REFERENCE.test(comment)
  )
    return true;
  if (
    comment === '// @durable-name' ||
    /^\/\* [@#]__PURE__ \*\/$/.test(comment)
  )
    return true;
  if (REGRESSION_ID.test(comment))
    return regressionTest(comment.slice('// regression: '.length)) === path;
  if (comment === '// @ts-check') return /\.[cm]?js$/.test(path);
  if (PG_OVERLOAD_SUPPRESSION.test(comment))
    return path === 'pkgs/sql-client-postgres-shared-ts/src/pg-types.ts';
  if (OXLINT_DIRECTIVE.test(comment))
    return isRegisteredLintSuppression(path, comment);
  if (
    path.endsWith('.tsx') &&
    comment.startsWith('/* ') &&
    comment.endsWith(' */')
  )
    return (
      OXLINT_DIRECTIVE.test(`//${comment.slice(2, -3)}`) &&
      isRegisteredLintSuppression(path, `//${comment.slice(2, -3)}`)
    );
  if (path === 'pkgs/bun-test-solid-client-ts/src/jest-dom.d.ts')
    return /^\/\* oxlint-(?:dis|en)able typescript\/consistent-type-definitions, typescript\/no-empty-object-type \*\/$/.test(
      comment
    );
  if (path === 'pkgs/ui-root-client-ts/src/icons.ts')
    return comment.startsWith('/*! Microsoft Fluent UI System Icons,');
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
  function visit(node: ts.Node): void {
    if (ts.isJSDoc(node)) {
      if (isJavaScriptType(path, node) || isStorybookDocumentation(path, node))
        documentation.add(node.pos);
    } else if (
      node.kind === ts.SyntaxKind.JsxText ||
      node.kind === ts.SyntaxKind.JsxTextAllWhiteSpaces
    ) {
      return;
    } else if (ts.isToken(node)) {
      ts.forEachTrailingCommentRange(text, node.pos, check);
      ts.forEachLeadingCommentRange(text, node.pos, check);
    } else {
      for (const child of node.getChildren(file)) visit(child);
    }
  }
  visit(file);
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
