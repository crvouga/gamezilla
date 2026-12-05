import ts from 'typescript';
import { SRP_THRESHOLDS, type SrpFinding, type SrpSourceFile } from './rules';

const IO_WALL_RE = /^\s*\/\/\s*@io-wall-ok\s+(.+)$/m;
const TEST_FILE_RE = /(?:^tests\/|\.test\.[cm]?[jt]sx?$|\.stories\.tsx?$)/;
const CODE_DIR_RE = /^(?:src|scripts)\//;
const TS_EXT_RE = /\.tsx?$/;
const MAX_AST_NODES = 100_000;

function hasExportModifier(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  return (
    ts
      .getModifiers(node)
      ?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword) === true
  );
}

function exportDeclarationCount(stmt: ts.ExportDeclaration): number {
  if (stmt.isTypeOnly) return 0;
  if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
    return stmt.exportClause.elements.filter((el) => !el.isTypeOnly).length;
  }
  return stmt.exportClause === undefined
    ? SRP_THRESHOLDS.maxModuleValueExports + 1
    : 0;
}

function statementExportCount(stmt: ts.Statement): number {
  if (ts.isExportDeclaration(stmt)) return exportDeclarationCount(stmt);
  if (!hasExportModifier(stmt)) return 0;
  if (ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt))
    return 0;
  return ts.isVariableStatement(stmt)
    ? stmt.declarationList.declarations.length
    : 1;
}

function countValueExports(sourceFile: ts.SourceFile): number {
  let count = 0;
  for (const stmt of sourceFile.statements) {
    count += statementExportCount(stmt);
  }
  return count;
}

function checkIoCapabilities(file: SrpSourceFile): SrpFinding[] {
  const match = IO_WALL_RE.exec(file.text);
  if (match === null) return [];
  const caps = (match[1] ?? '')
    .trim()
    .split(/\s+/)
    .filter((entry) => entry.length > 0);
  const limit = file.path.startsWith('scripts/')
    ? SRP_THRESHOLDS.maxScriptIoCapabilities
    : SRP_THRESHOLDS.maxSrcIoCapabilities;
  if (caps.length <= limit) return [];
  return [
    {
      rule: 'SRP-MOD-IO-CAPS',
      target: file.path,
      message: `declares ${String(caps.length)} @io-wall-ok capabilities (${caps.join(', ')}); max ${String(limit)}`,
      remedy:
        'split side effects by capability (separate network client, subprocess runner, filesystem store, and CLI entrypoint)',
    },
  ];
}

type ExportedCallable = {
  readonly name: string;
  readonly parameters: ts.NodeArray<ts.ParameterDeclaration>;
  readonly body: ts.ConciseBody;
};

function booleanParameterNames(
  parameters: ts.NodeArray<ts.ParameterDeclaration>
): readonly string[] {
  const names: string[] = [];
  for (const param of parameters) {
    if (!ts.isIdentifier(param.name)) continue;
    if (param.type?.kind === ts.SyntaxKind.BooleanKeyword) {
      names.push(param.name.text);
    }
  }
  return names;
}

function callableFromDeclaration(
  decl: ts.VariableDeclaration
): ExportedCallable | undefined {
  if (!ts.isIdentifier(decl.name) || decl.initializer === undefined)
    return undefined;
  const init = decl.initializer;
  if (!ts.isArrowFunction(init) && !ts.isFunctionExpression(init))
    return undefined;
  return { name: decl.name.text, parameters: init.parameters, body: init.body };
}

function exportedCallables(stmt: ts.Statement): readonly ExportedCallable[] {
  if (!hasExportModifier(stmt)) return [];
  if (ts.isFunctionDeclaration(stmt)) {
    return stmt.body !== undefined && stmt.name !== undefined
      ? [{ name: stmt.name.text, parameters: stmt.parameters, body: stmt.body }]
      : [];
  }
  if (!ts.isVariableStatement(stmt)) return [];
  return stmt.declarationList.declarations
    .map(callableFromDeclaration)
    .filter((entry): entry is ExportedCallable => entry !== undefined);
}

function expressionContainsIdentifier(
  root: ts.Expression,
  targetName: string
): boolean {
  const stack: ts.Node[] = [root];
  for (let steps = 0; steps < MAX_AST_NODES && stack.length > 0; steps += 1) {
    const node = stack.pop();
    if (node === undefined) break;
    if (ts.isIdentifier(node) && node.text === targetName) return true;
    ts.forEachChild(node, (child) => {
      stack.push(child);
    });
  }
  return false;
}

function bodyBranchesOn(body: ts.ConciseBody, paramName: string): boolean {
  const stack: ts.Node[] = [body];
  for (let steps = 0; steps < MAX_AST_NODES && stack.length > 0; steps += 1) {
    const node = stack.pop();
    if (node === undefined) break;
    if (
      ts.isIfStatement(node) &&
      expressionContainsIdentifier(node.expression, paramName)
    )
      return true;
    if (
      ts.isConditionalExpression(node) &&
      expressionContainsIdentifier(node.condition, paramName)
    )
      return true;
    ts.forEachChild(node, (child) => {
      if (!ts.isFunctionLike(child)) stack.push(child);
    });
  }
  return false;
}

function callableBoolFindings(
  path: string,
  callable: ExportedCallable
): SrpFinding[] {
  const findings: SrpFinding[] = [];
  for (const paramName of booleanParameterNames(callable.parameters)) {
    if (!bodyBranchesOn(callable.body, paramName)) continue;
    findings.push({
      rule: 'SRP-FN-BOOL-FLAG',
      target: `${path}:${callable.name}`,
      message: `exported function "${callable.name}" branches on boolean control flag "${paramName}"`,
      remedy:
        'split into two focused named functions instead of switching behavior with a boolean flag',
    });
  }
  return findings;
}

function checkBooleanControlFlags(
  path: string,
  sourceFile: ts.SourceFile
): SrpFinding[] {
  if (!path.startsWith('src/')) return [];
  const findings: SrpFinding[] = [];
  for (const stmt of sourceFile.statements) {
    for (const callable of exportedCallables(stmt)) {
      findings.push(...callableBoolFindings(path, callable));
    }
  }
  return findings;
}

export function moduleCohesionFindings(
  modules: readonly SrpSourceFile[]
): readonly SrpFinding[] {
  const findings: SrpFinding[] = [];
  for (const file of modules) {
    if (
      !CODE_DIR_RE.test(file.path) ||
      !TS_EXT_RE.test(file.path) ||
      TEST_FILE_RE.test(file.path) ||
      file.path.endsWith('.d.ts')
    )
      continue;
    findings.push(...checkIoCapabilities(file));
    const scriptKind = file.path.endsWith('.tsx')
      ? ts.ScriptKind.TSX
      : ts.ScriptKind.TS;
    const sourceFile = ts.createSourceFile(
      file.path,
      file.text,
      ts.ScriptTarget.Latest,
      true,
      scriptKind
    );
    const exportsCount = countValueExports(sourceFile);
    if (exportsCount > SRP_THRESHOLDS.maxModuleValueExports) {
      findings.push({
        rule: 'SRP-MOD-EXPORTS',
        target: file.path,
        message: `module exports ${String(exportsCount)} runtime values/functions (max ${String(SRP_THRESHOLDS.maxModuleValueExports)})`,
        remedy:
          'split grab-bag module into smaller cohesive modules with one responsibility each',
      });
    }
    findings.push(...checkBooleanControlFlags(file.path, sourceFile));
  }
  return findings;
}
