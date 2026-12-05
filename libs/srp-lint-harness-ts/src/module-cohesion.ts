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

function countValueExports(sourceFile: ts.SourceFile): number {
  let count = 0;
  for (const stmt of sourceFile.statements) {
    if (ts.isExportDeclaration(stmt)) {
      if (stmt.isTypeOnly) continue;
      if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
        count += stmt.exportClause.elements.filter(
          (el) => !el.isTypeOnly
        ).length;
      }
      continue;
    }
    if (!hasExportModifier(stmt)) continue;
    if (ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt))
      continue;
    if (ts.isVariableStatement(stmt)) {
      count += stmt.declarationList.declarations.length;
      continue;
    }
    count += 1;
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

function booleanParameterNames(fn: ts.FunctionDeclaration): readonly string[] {
  const names: string[] = [];
  for (const param of fn.parameters) {
    if (!ts.isIdentifier(param.name)) continue;
    if (param.type?.kind === ts.SyntaxKind.BooleanKeyword) {
      names.push(param.name.text);
    }
  }
  return names;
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

function bodyBranchesOn(body: ts.Block, paramName: string): boolean {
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

function checkBooleanControlFlags(
  path: string,
  sourceFile: ts.SourceFile
): SrpFinding[] {
  if (!path.startsWith('src/')) return [];
  const findings: SrpFinding[] = [];
  for (const stmt of sourceFile.statements) {
    if (!ts.isFunctionDeclaration(stmt) || !hasExportModifier(stmt)) continue;
    if (stmt.body === undefined || stmt.name === undefined) continue;
    const boolParams = booleanParameterNames(stmt);
    for (const paramName of boolParams) {
      if (!bodyBranchesOn(stmt.body, paramName)) continue;
      findings.push({
        rule: 'SRP-FN-BOOL-FLAG',
        target: `${path}:${stmt.name.text}`,
        message: `exported function "${stmt.name.text}" branches on boolean control flag "${paramName}"`,
        remedy:
          'split into two focused named functions instead of switching behavior with a boolean flag',
      });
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
