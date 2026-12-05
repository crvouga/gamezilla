import ts from 'typescript';
import { walkSyntax } from './determinism-sql';

function bunGlobScan(
  node: ts.Node,
  file: ts.SourceFile
): ts.NewExpression | undefined {
  if (
    !ts.isCallExpression(node) ||
    !ts.isPropertyAccessExpression(node.expression)
  ) {
    return undefined;
  }
  const scan = node.expression;
  const constructor = scan.expression;
  const scansMetaDir =
    scan.name.text === 'scanSync' &&
    node.arguments.length === 1 &&
    node.arguments[0]?.getText(file) === 'import.meta.dir';
  return scansMetaDir &&
    ts.isNewExpression(constructor) &&
    constructor.expression.getText(file) === 'Bun.Glob'
    ? constructor
    : undefined;
}

function scannedGlob(node: ts.Node, file: ts.SourceFile): string | undefined {
  const constructor = bunGlobScan(node, file);
  const pattern = constructor?.arguments?.[0];
  return pattern !== undefined && ts.isStringLiteral(pattern)
    ? pattern.text
    : undefined;
}

export function stepRegistrationGlobs(source: string): readonly string[] {
  const file = ts.createSourceFile(
    'entry.ts',
    source,
    ts.ScriptTarget.Latest,
    true
  );
  const globs: string[] = [];
  walkSyntax(file, (node) => {
    const glob = scannedGlob(node, file);
    if (glob !== undefined) globs.push(glob);
  });
  return globs;
}
