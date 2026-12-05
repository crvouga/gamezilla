import ts from 'typescript';
import type { Report } from './pattern-shared';
import { memberName } from './pattern-shared';
import {
  COMBINED_COMPONENT,
  OPEN_STYLE_PROP,
  VISUAL_PROP,
} from './pattern-vocabulary';
import { walkPreorder } from './tree-walk';

function typeChildren(node: ts.Node): readonly ts.Node[] {
  if (ts.isUnionTypeNode(node) || ts.isIntersectionTypeNode(node))
    return node.types;
  if (ts.isParenthesizedTypeNode(node)) return [node.type];
  return [];
}

function isPrimitiveKeyword(node: ts.Node): boolean {
  return (
    node.kind === ts.SyntaxKind.StringKeyword ||
    node.kind === ts.SyntaxKind.NumberKeyword
  );
}

function hasPrimitiveType(type: ts.TypeNode | undefined): boolean {
  if (type === undefined) return false;
  let found = false;
  walkPreorder<ts.Node>([type], typeChildren, (node) => {
    if (isPrimitiveKeyword(node)) found = true;
  });
  return found;
}

function checkUiMember(
  node: ts.PropertySignature | ts.PropertyDeclaration,
  report: Report
): void {
  const name = memberName(node.name);
  if (name === undefined) return;
  if (OPEN_STYLE_PROP.test(name))
    report(
      node.getStart(),
      'open-style-prop',
      `prop \`${name}\` hands styling to the caller`
    );
  else if (VISUAL_PROP.test(name) && hasPrimitiveType(node.type))
    report(
      node.getStart(),
      'untyped-visual-prop',
      `visual prop \`${name}\` accepts string or number; type it as a union of token names`
    );
}

export function checkUiNode(node: ts.Node, report: Report): void {
  if (ts.isPropertySignature(node) || ts.isPropertyDeclaration(node))
    checkUiMember(node, report);
  if (
    ts.isTypeReferenceNode(node) &&
    /^(JSX\.[A-Za-z]*Attributes(<|$)|ComponentProps<\s*['"])/.test(
      node.getText()
    )
  )
    report(
      node.getStart(),
      'open-props',
      `\`${node.typeName.getText()}\` opens the prop allowlist to every DOM attribute`
    );
  if (
    (ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node)) &&
    node.name !== undefined &&
    ts.isIdentifier(node.name) &&
    COMBINED_COMPONENT.test(node.name.text)
  )
    report(
      node.getStart(),
      'combined-component',
      `\`${node.name.text}\` welds semantics to layout; compose the two components`
    );
}
