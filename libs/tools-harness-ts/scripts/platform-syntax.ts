import ts from 'typescript';
import { boundedTreeWalk, unwindBounded, walkSyntax } from './bounded-walk';

const GLOBAL_ROOTS = new Set(['window', 'globalThis', 'self']);
export const GLOBAL_RECEIVERS = new Set([
  'window',
  'globalThis',
  'self',
  'document',
  'visualViewport',
  'screen',
  'screen.orientation',
]);

export function lineOf(source: ts.SourceFile, node: ts.Node): number {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

type AccessPath = {
  readonly root: ts.Node;
  readonly names: readonly string[];
};

function accessPath(node: ts.Node): AccessPath {
  const names: string[] = [];
  const root = unwindBounded(node, (current) => {
    if (!ts.isPropertyAccessExpression(current)) return undefined;
    names.unshift(current.name.text);
    return current.expression;
  });
  return { root, names };
}

function accessChain(node: ts.Node): string | undefined {
  const { root, names } = accessPath(node);
  return ts.isIdentifier(root) ? [root.text, ...names].join('.') : undefined;
}

export function globalChain(node: ts.Node): string | undefined {
  const chain = accessChain(node);
  if (chain === undefined) return undefined;
  const [root, ...rest] = chain.split('.');
  return root !== undefined && GLOBAL_ROOTS.has(root) && rest.length > 0
    ? rest.join('.')
    : chain;
}

export function walk(
  source: ts.SourceFile,
  visit: (node: ts.Node) => void
): void {
  walkSyntax(source, visit);
}

export function collect(
  source: ts.SourceFile,
  matches: (node: ts.Node) => boolean
): readonly ts.Node[] {
  const out: ts.Node[] = [];
  walk(source, (node) => {
    if (matches(node)) out.push(node);
  });
  return out;
}

function bindingChildren(name: ts.BindingName): readonly ts.BindingName[] {
  if (ts.isIdentifier(name)) return [];
  const elements: readonly ts.ArrayBindingElement[] = name.elements;
  return elements.flatMap((element) =>
    ts.isBindingElement(element) ? [element.name] : []
  );
}

function bindingNames(name: ts.BindingName, into: Set<string>): void {
  boundedTreeWalk([name], bindingChildren, (node) => {
    if (ts.isIdentifier(node)) into.add(node.text);
  });
}

export function declaredNames(source: ts.SourceFile): ReadonlySet<string> {
  const names = new Set<string>();
  walk(source, (node) => {
    if (ts.isVariableDeclaration(node) || ts.isParameter(node)) {
      bindingNames(node.name, names);
    }
    if (ts.isFunctionDeclaration(node) && node.name !== undefined) {
      names.add(node.name.text);
    }
    if (ts.isImportClause(node) && node.name !== undefined) {
      names.add(node.name.text);
    }
    if (ts.isImportSpecifier(node) || ts.isNamespaceImport(node)) {
      names.add(node.name.text);
    }
  });
  return names;
}

export function rootOf(node: ts.Node): ts.Identifier | undefined {
  const { root } = accessPath(node);
  return ts.isIdentifier(root) ? root : undefined;
}

function isMatchingBareCall(
  node: ts.Identifier,
  matches: (chain: string) => boolean
): boolean {
  const parent = node.parent;
  const isBareCall = ts.isCallExpression(parent) && parent.expression === node;
  return isBareCall && !GLOBAL_ROOTS.has(node.text) && matches(node.text);
}

function isMatchingMember(
  node: ts.PropertyAccessExpression,
  matches: (chain: string) => boolean
): boolean {
  if (ts.isPropertyAccessExpression(node.parent)) return false;
  const chain = globalChain(node);
  return chain !== undefined && matches(chain);
}

function isMatchingChain(
  node: ts.Node,
  declared: ReadonlySet<string>,
  matches: (chain: string) => boolean
): boolean {
  if (!ts.isPropertyAccessExpression(node) && !ts.isIdentifier(node)) {
    return false;
  }
  const root = rootOf(node);
  if (root === undefined || declared.has(root.text)) return false;
  return ts.isIdentifier(node)
    ? isMatchingBareCall(node, matches)
    : isMatchingMember(node, matches);
}

export function chainMatches(
  source: ts.SourceFile,
  matches: (chain: string) => boolean
): readonly ts.Node[] {
  const declared = declaredNames(source);
  return collect(source, (node) => isMatchingChain(node, declared, matches));
}

function moduleSpecifiers(source: ts.SourceFile): readonly ts.StringLiteral[] {
  const out: ts.StringLiteral[] = [];
  walk(source, (node) => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      out.push(node.moduleSpecifier);
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const [argument] = node.arguments;
      if (argument !== undefined && ts.isStringLiteral(argument))
        out.push(argument);
    }
  });
  return out;
}

export function importsMatching(pattern: RegExp) {
  return (source: ts.SourceFile): readonly ts.Node[] =>
    moduleSpecifiers(source).filter((specifier) =>
      pattern.test(specifier.text)
    );
}
