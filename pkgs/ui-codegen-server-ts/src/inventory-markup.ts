import ts from 'typescript';
import type { AttributeFact, MarkupFact } from './inventory-types';
import { walkSyntax } from './inventory-walk';

export const KEY_NAMES: ReadonlySet<string> = new Set([
  'Enter',
  'Escape',
  'Esc',
  ' ',
  'Spacebar',
  'Tab',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Backspace',
  'Delete',
]);

const SHARED_PREFIX = '@pkgs/ui-root-shared-ts/';

const EQUALITY = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);

function isPropertyNamed(node: ts.Node, parent: ts.Node): boolean {
  return ts.isPropertyAssignment(parent) && parent.name === node;
}

function isComparedKeyLiteral(
  node: ts.StringLiteral,
  parent: ts.Node
): boolean {
  return (
    (ts.isBinaryExpression(parent) &&
      EQUALITY.has(parent.operatorToken.kind)) ||
    ts.isCaseClause(parent) ||
    ts.isArrayLiteralExpression(parent) ||
    isPropertyNamed(node, parent)
  );
}

export function keyAt(node: ts.Node): string | null {
  const parent = node.parent;
  if (parent === undefined) return null;
  if (ts.isStringLiteral(node) && KEY_NAMES.has(node.text)) {
    return isComparedKeyLiteral(node, parent) ? node.text : null;
  }
  if (
    ts.isIdentifier(node) &&
    KEY_NAMES.has(node.text) &&
    isPropertyNamed(node, parent)
  ) {
    return node.text;
  }
  return null;
}

type Collector = {
  dataComponents: Set<string>;
  roles: Set<string>;
  aria: AttributeFact[];
  domEvents: AttributeFact[];
  dataAttributes: AttributeFact[];
  tabIndex: AttributeFact[];
  classStates: AttributeFact[];
  classes: Set<string>;
  testIds: Set<string>;
  keys: Set<string>;
  globalKeyListeners: number;
  defaults: Map<string, string>;
  sharedModules: Set<string>;
};

function emptyCollector(): Collector {
  return {
    dataComponents: new Set(),
    roles: new Set(),
    aria: [],
    domEvents: [],
    dataAttributes: [],
    tabIndex: [],
    classStates: [],
    classes: new Set(),
    testIds: new Set(),
    keys: new Set(),
    globalKeyListeners: 0,
    defaults: new Map(),
    sharedModules: new Set(),
  };
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function tagName(node: ts.JsxAttribute): string {
  const owner = node.parent.parent;
  if (ts.isJsxOpeningElement(owner) || ts.isJsxSelfClosingElement(owner)) {
    return owner.tagName.getText();
  }
  return '?';
}

function attributeValue(node: ts.JsxAttribute): string {
  const init = node.initializer;
  if (init === undefined) return 'true';
  if (ts.isStringLiteral(init)) return JSON.stringify(init.text);
  if (ts.isJsxExpression(init) && init.expression !== undefined) {
    return oneLine(init.expression.getText());
  }
  return oneLine(init.getText());
}

function stringsIn(node: ts.Node): string[] {
  const out: string[] = [];
  walkSyntax(node, (n) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      out.push(n.text);
    } else if (ts.isTemplateExpression(n)) {
      out.push(n.head.text, ...n.templateSpans.map((s) => s.literal.text));
    }
  });
  return out;
}

function addClasses(into: Set<string>, texts: readonly string[]): void {
  for (const text of texts) {
    for (const name of text.split(/\s+/)) if (name !== '') into.add(name);
  }
}

function classStates(node: ts.JsxAttribute): AttributeFact[] {
  const init = node.initializer;
  if (init === undefined || !ts.isJsxExpression(init)) return [];
  const value = init.expression;
  if (value === undefined) return [];
  const objects = ts.isArrayLiteralExpression(value)
    ? value.elements.filter(ts.isObjectLiteralExpression)
    : ts.isObjectLiteralExpression(value)
      ? [value]
      : [];
  const element = tagName(node);
  return objects.flatMap((object) =>
    object.properties.flatMap((p) => {
      if (!ts.isPropertyAssignment(p)) return [];
      const name = ts.isStringLiteral(p.name) ? p.name.text : p.name.getText();
      return [{ element, name, value: oneLine(p.initializer.getText()) }];
    })
  );
}

function onDataSetAttribute(
  node: ts.JsxAttribute,
  element: string,
  c: Collector
): void {
  const init = node.initializer;
  const object =
    init !== undefined && ts.isJsxExpression(init)
      ? init.expression
      : undefined;
  if (object !== undefined && ts.isObjectLiteralExpression(object)) {
    onDataSet(object, element, c);
  }
}

function onClassAttribute(node: ts.JsxAttribute, c: Collector): void {
  const init = node.initializer;
  if (init === undefined) {
    throw new Error('expected the class attribute initializer to be present');
  }
  c.classStates.push(...classStates(node));
  addClasses(c.classes, stringsIn(init));
}

function recordAttributeFact(fact: AttributeFact, c: Collector): void {
  const { element, name } = fact;
  if (name.startsWith('aria-')) c.aria.push(fact);
  else if (name === 'tabIndex' || name === 'tabindex') c.tabIndex.push(fact);
  else if (name.startsWith('data-')) c.dataAttributes.push(fact);
  else if (/^[a-z]/.test(element) && /^on[A-Z:]/.test(name)) {
    c.domEvents.push(fact);
  }
}

function onAttribute(node: ts.JsxAttribute, c: Collector): void {
  const name = node.name.getText();
  const element = tagName(node);
  const fact = { element, name, value: attributeValue(node) };
  if (name === 'role') {
    c.roles.add(fact.value.replace(/^"|"$/g, ''));
  } else if (name === 'class' && node.initializer !== undefined) {
    onClassAttribute(node, c);
  } else if (name === 'dataSet') {
    onDataSetAttribute(node, element, c);
  } else if (name === 'data-testid' || name === 'testId') {
    c.testIds.add(fact.value);
  } else {
    recordAttributeFact(fact, c);
  }
}

function spreadTarget(node: ts.Node): string {
  const spread = node.parent;
  const owner = spread?.parent?.parent;
  if (
    spread !== undefined &&
    ts.isJsxSpreadAttribute(spread) &&
    owner !== undefined &&
    (ts.isJsxOpeningElement(owner) || ts.isJsxSelfClosingElement(owner))
  ) {
    return owner.tagName.getText();
  }
  return '?';
}

function onDataSet(
  object: ts.ObjectLiteralExpression,
  element: string,
  c: Collector
): void {
  for (const p of object.properties) {
    if (!ts.isPropertyAssignment(p)) continue;
    const key = ts.isStringLiteral(p.name) ? p.name.text : p.name.getText();
    const value = oneLine(p.initializer.getText());
    if (key === 'testid') c.testIds.add(value);
    else if (key !== 'component') {
      c.dataAttributes.push({ element, name: `data-${key}`, value });
    }
  }
}

function onDataAttrsCall(node: ts.CallExpression, c: Collector): void {
  const bag = node.arguments.at(-1);
  if (bag !== undefined && ts.isObjectLiteralExpression(bag)) {
    onDataSet(bag, spreadTarget(node), c);
  }
}

function onMergeCall(args: readonly ts.Expression[], c: Collector): void {
  const [first, second] = args;
  if (
    first === undefined ||
    second === undefined ||
    !ts.isObjectLiteralExpression(first)
  ) {
    return;
  }
  for (const p of first.properties) {
    if (ts.isPropertyAssignment(p)) {
      c.defaults.set(p.name.getText(), oneLine(p.initializer.getText()));
    }
  }
}

function isKeyListener(
  callee: string,
  first: ts.Expression | undefined
): boolean {
  return (
    callee.endsWith('addEventListener') &&
    first !== undefined &&
    ts.isStringLiteral(first) &&
    first.text.startsWith('key')
  );
}

function onCall(node: ts.CallExpression, c: Collector): void {
  const callee = node.expression.getText();
  if (callee === 'dataAttrs' || callee === 'componentDataAttrs') {
    onDataAttrsCall(node, c);
  } else if (isKeyListener(callee, node.arguments[0])) {
    c.globalKeyListeners += 1;
  } else if (callee === 'merge') {
    onMergeCall(node.arguments, c);
  }
}

function onBinary(node: ts.BinaryExpression, c: Collector): void {
  if (node.operatorToken.kind !== ts.SyntaxKind.QuestionQuestionToken) return;
  const left = node.left;
  if (
    ts.isPropertyAccessExpression(left) &&
    left.expression.getText() === 'props' &&
    !c.defaults.has(left.name.text)
  ) {
    c.defaults.set(left.name.text, oneLine(node.right.getText()));
  }
}

function onProperty(node: ts.PropertyAssignment, c: Collector): void {
  if (
    node.name.getText() === 'component' &&
    ts.isStringLiteral(node.initializer) &&
    /^[A-Z][A-Za-z0-9]*$/.test(node.initializer.text)
  ) {
    c.dataComponents.add(node.initializer.text);
  }
}

function onImport(node: ts.ImportDeclaration, c: Collector): void {
  if (!ts.isStringLiteral(node.moduleSpecifier)) return;
  const specifier = node.moduleSpecifier.text;
  if (specifier.startsWith(SHARED_PREFIX) && !node.importClause?.isTypeOnly) {
    c.sharedModules.add(specifier.slice(SHARED_PREFIX.length));
  }
}

function visitNode(node: ts.Node, c: Collector): void {
  if (ts.isJsxAttribute(node)) onAttribute(node, c);
  else if (ts.isCallExpression(node)) onCall(node, c);
  else if (ts.isBinaryExpression(node)) onBinary(node, c);
  else if (ts.isImportDeclaration(node)) onImport(node, c);
  else if (ts.isPropertyAssignment(node)) onProperty(node, c);
  const key = keyAt(node);
  if (key !== null) c.keys.add(key);
}

const sorted = (values: Iterable<string>): string[] => [...values].sort();

export function readMarkup(source: ts.SourceFile): MarkupFact {
  const c = emptyCollector();
  const syntax = ts.createSourceFile(
    source.fileName,
    source.text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  walkSyntax(syntax, (node) => {
    visitNode(node, c);
  });
  return {
    dataComponents: sorted(c.dataComponents),
    roles: sorted(c.roles),
    aria: c.aria,
    domEvents: c.domEvents,
    dataAttributes: c.dataAttributes,
    tabIndex: c.tabIndex,
    classStates: c.classStates,
    classes: sorted(c.classes),
    testIds: sorted(c.testIds),
    keys: sorted(c.keys),
    globalKeyListeners: c.globalKeyListeners,
    defaults: c.defaults,
    sharedModules: sorted(c.sharedModules),
  };
}

export function readKeys(source: ts.SourceFile): string[] {
  const keys = new Set<string>();
  walkSyntax(source, (node) => {
    const key = keyAt(node);
    if (key !== null) keys.add(key);
  });
  return sorted(keys);
}
