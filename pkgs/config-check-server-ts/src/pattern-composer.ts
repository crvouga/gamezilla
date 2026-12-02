import ts from 'typescript';
import type { Report } from './pattern-shared';
import { memberName } from './pattern-shared';
import {
  CSS_IN_JS_TAGS,
  GLOBAL_OBJECTS,
  PLATFORM_GLOBALS,
  Z_INDEX_NAMES,
} from './pattern-vocabulary';

// Nodes whose `name` property is a declaration of a member, not a reference.
type NamedMember =
  | ts.PropertyAssignment
  | ts.PropertySignature
  | ts.PropertyDeclaration
  | ts.MethodDeclaration
  | ts.MethodSignature
  | ts.GetAccessorDeclaration
  | ts.SetAccessorDeclaration
  | ts.EnumMember
  | ts.JsxAttribute
  | ts.NamedTupleMember;

const NAMED_MEMBER_TESTS: readonly ((node: ts.Node) => boolean)[] = [
  ts.isPropertyAssignment,
  ts.isPropertySignature,
  ts.isPropertyDeclaration,
  ts.isMethodDeclaration,
  ts.isMethodSignature,
  ts.isGetAccessorDeclaration,
  ts.isSetAccessorDeclaration,
  ts.isEnumMember,
  ts.isJsxAttribute,
  ts.isNamedTupleMember,
];

// Parents under which an identifier never refers to a value.
const NON_REFERENCE_PARENT_TESTS: readonly ((node: ts.Node) => boolean)[] = [
  ts.isLabeledStatement,
  ts.isBreakOrContinueStatement,
  ts.isImportSpecifier,
  ts.isExportSpecifier,
];

function isNamedMember(node: ts.Node): node is NamedMember {
  return NAMED_MEMBER_TESTS.some((test) => test(node));
}

function isReference(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent)) return parent.expression === node;
  if (ts.isQualifiedName(parent)) return parent.left === node;
  if (ts.isBindingElement(parent)) return parent.propertyName !== node;
  if (isNamedMember(parent)) return parent.name !== node;
  return !NON_REFERENCE_PARENT_TESTS.some((test) => test(parent));
}

function cssInJsRoot(callee: ts.Expression): ts.Expression {
  return ts.isPropertyAccessExpression(callee) ? callee.expression : callee;
}

function reportCssInJs(
  root: ts.Expression,
  node: ts.Node,
  report: Report
): void {
  if (ts.isIdentifier(root) && CSS_IN_JS_TAGS.has(root.text))
    report(node.getStart(), 'css-in-js', `CSS-in-JS \`${root.text}\``);
}

function checkCssInJs(
  node: ts.Node,
  declared: ReadonlySet<string>,
  report: Report
): void {
  if (ts.isTaggedTemplateExpression(node)) {
    reportCssInJs(cssInJsRoot(node.tag), node, report);
  } else if (
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    !declared.has(node.expression.text)
  ) {
    reportCssInJs(node.expression, node, report);
  }
}

function checkTypeAssertion(node: ts.Node, report: Report): void {
  if (ts.isAsExpression(node) && node.type.getText() !== 'const')
    report(
      node.getStart(),
      'type-assertion',
      `\`as ${node.type.getText().slice(0, 40)}\`; narrow with a guard or annotate the declaration`
    );
  if (ts.isTypeAssertionExpression(node) && node.type.getText() !== 'const')
    report(node.getStart(), 'type-assertion', 'angle-bracket type assertion');
}

function checkZIndexProperty(node: ts.Node, report: Report): void {
  if (
    ts.isPropertyAssignment(node) &&
    Z_INDEX_NAMES.has(memberName(node.name) ?? '') &&
    ts.isNumericLiteral(node.initializer)
  )
    report(node.getStart(), 'raw-visual-value', 'numeric z-index');
}

function checkPlatformGlobalIdentifier(
  node: ts.Node,
  declared: ReadonlySet<string>,
  report: Report
): void {
  if (
    ts.isIdentifier(node) &&
    PLATFORM_GLOBALS.has(node.text) &&
    !declared.has(node.text) &&
    isReference(node)
  )
    report(
      node.getStart(),
      'platform-global',
      `platform global \`${node.text}\`; use a design-system or port API`
    );
}

function checkPlatformGlobalMember(
  node: ts.Node,
  declared: ReadonlySet<string>,
  report: Report
): void {
  if (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    GLOBAL_OBJECTS.has(node.expression.text) &&
    node.expression.text !== 'window' &&
    !declared.has(node.expression.text) &&
    PLATFORM_GLOBALS.has(node.name.text)
  )
    report(
      node.getStart(),
      'platform-global',
      `platform global \`${node.expression.text}.${node.name.text}\``
    );
}

export function checkComposerNode(
  node: ts.Node,
  declared: ReadonlySet<string>,
  report: Report
): void {
  checkCssInJs(node, declared, report);
  checkTypeAssertion(node, report);
  checkZIndexProperty(node, report);
  checkPlatformGlobalIdentifier(node, declared, report);
  checkPlatformGlobalMember(node, declared, report);
}
