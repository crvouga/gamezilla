import ts from 'typescript';
import type { P10RuleId } from './p10-rules';

function isRuntimeNamespace(node: ts.Node, filePath: string): boolean {
  return (
    !filePath.endsWith('.d.ts') &&
    ts.isModuleDeclaration(node) &&
    (node.flags & ts.NodeFlags.Namespace) !== 0
  );
}

function isExportStar(node: ts.Node): boolean {
  return (
    ts.isExportDeclaration(node) &&
    node.exportClause === undefined &&
    node.moduleSpecifier !== undefined
  );
}

export function syntaxBanFindings(
  node: ts.Node,
  filePath: string
): readonly [P10RuleId, string][] {
  const found: [P10RuleId, string][] = [];
  if (ts.isForInStatement(node))
    found.push([
      'P10-2-FOR-IN',
      '`for … in` traverses inherited prototype keys',
    ]);
  if (isExportStar(node))
    found.push([
      'P10-6-EXPORT-STAR',
      '`export *` hides the module export surface',
    ]);
  if (ts.isEnumDeclaration(node))
    found.push(['P10-8-ENUM', 'TypeScript `enum` emits hidden runtime code']);
  if (isRuntimeNamespace(node, filePath))
    found.push([
      'P10-8-NAMESPACE',
      'TypeScript `namespace` emits hidden scope-merging code',
    ]);
  return found;
}
