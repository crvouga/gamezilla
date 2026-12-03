import ts from 'typescript';
import type { P10Finding } from './p10-rules';
import {
  asDefinition,
  createResolver,
  type Definition,
  isReferenceName,
  type Resolver,
} from './p10-scope';
import { walkAst } from './p10-walk';

function enclosingClass(node: ts.Node): ts.ClassLikeDeclaration | undefined {
  let current: ts.Node | undefined = node.parent;
  for (let hops = 0; hops < 4096 && current !== undefined; hops++) {
    if (ts.isClassDeclaration(current) || ts.isClassExpression(current))
      return current;
    current = current.parent;
  }
  return undefined;
}

function classMember(
  owner: ts.ClassLikeDeclaration,
  name: string
): Definition | undefined {
  for (const member of owner.members) {
    if (member.name === undefined || ts.isComputedPropertyName(member.name))
      continue;
    if (member.name.getText() !== name) continue;
    if (ts.isMethodDeclaration(member)) return asDefinition(member);
    if (ts.isPropertyDeclaration(member))
      return asDefinition(member.initializer);
  }
  return undefined;
}

function referencedDefinition(
  node: ts.Node,
  resolve: Resolver
): Definition | undefined {
  if (ts.isIdentifier(node) && isReferenceName(node)) {
    const found = resolve(node);
    return found?.kind === 'function' ? found.node : undefined;
  }
  if (
    ts.isPropertyAccessExpression(node) &&
    node.expression.kind === ts.SyntaxKind.ThisKeyword
  ) {
    const owner = enclosingClass(node);
    return owner === undefined ? undefined : classMember(owner, node.name.text);
  }
  return undefined;
}

function collectEdges(file: ts.SourceFile): Map<Definition, Set<Definition>> {
  const resolve = createResolver();
  const edges = new Map<Definition, Set<Definition>>();
  const owners: (Definition | undefined)[] = [];
  walkAst(file, {
    enter: (node) => {
      const definition = isNamedDefinition(node)
        ? asDefinition(node)
        : undefined;
      if (definition !== undefined) {
        edges.set(definition, edges.get(definition) ?? new Set());
        owners.push(definition);
        return;
      }
      const owner = owners.at(-1);
      const target =
        owner === undefined ? undefined : referencedDefinition(node, resolve);
      if (owner !== undefined && target !== undefined)
        edges.get(owner)?.add(target);
    },
    exit: (node) => {
      if (isNamedDefinition(node) && asDefinition(node) !== undefined)
        owners.pop();
    },
  });
  return edges;
}

function isNamedDefinition(node: ts.Node): boolean {
  if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node))
    return true;
  if (ts.isFunctionExpression(node))
    return node.name !== undefined || isBound(node);
  return ts.isArrowFunction(node) && isBound(node);
}

function isBound(node: ts.Node): boolean {
  const parent = node.parent;
  return (
    (ts.isVariableDeclaration(parent) && parent.initializer === node) ||
    (ts.isPropertyDeclaration(parent) && parent.initializer === node)
  );
}

function cyclicMembers(
  edges: ReadonlyMap<Definition, ReadonlySet<Definition>>
): ReadonlySet<Definition> {
  const cyclic = new Set<Definition>();
  for (const [start] of edges) {
    if (reaches(edges, start, start)) cyclic.add(start);
  }
  return cyclic;
}

function reaches(
  edges: ReadonlyMap<Definition, ReadonlySet<Definition>>,
  from: Definition,
  target: Definition
): boolean {
  const seen = new Set<Definition>();
  const pending = [...(edges.get(from) ?? [])];
  for (let steps = 0; steps < 1_000_000; steps++) {
    const next = pending.pop();
    if (next === undefined) return false;
    if (next === target) return true;
    if (seen.has(next)) continue;
    seen.add(next);
    pending.push(...(edges.get(next) ?? []));
  }
  return true;
}

function definitionName(node: Definition): string {
  if (node.name !== undefined) return node.name.getText();
  const parent = node.parent;
  if (ts.isVariableDeclaration(parent) || ts.isPropertyDeclaration(parent))
    return parent.name.getText();
  return 'anonymous function';
}

export function recursionFindings(file: ts.SourceFile): readonly P10Finding[] {
  const cyclic = cyclicMembers(collectEdges(file));
  return [...cyclic].map((node) => ({
    rule: 'P10-1-RECURSION',
    line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
    message: `${definitionName(node)} can reach itself; recursion has no mechanically established bound. Use boundedWalk or an explicit stack with a limit.`,
  }));
}
