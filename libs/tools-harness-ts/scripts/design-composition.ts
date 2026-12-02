import ts from 'typescript';

export type CompositionSource = {
  readonly path: string;
  readonly text: string;
};

const RESTYLING_ATTRIBUTES = new Set(['class', 'style']);
const APPEARANCE_ATTRIBUTES = new Set(['radius', 'border']);
const GLYPH_TAG = /(?:^|\.)(?:[A-Za-z0-9]+(?:Icon|Art)|[iI]con)$/;
const GLYPH_INTERNALS = new Set(['color', 'strokeWidth']);
const PIXEL_HELPERS = new Set([
  'iconPixels',
  'iconEdge',
  'avatarPixels',
  'avatarSizePx',
  'iconButtonPixels',
  'statusDotPixels',
]);
const DIMENSION_ATTRIBUTES = new Set([
  'size',
  'width',
  'height',
  'minWidth',
  'maxWidth',
  'minHeight',
  'maxHeight',
]);
const FILL_OWNERS = new Set([
  'Surface',
  'Toolbar',
  'Pane',
  'ScrollView',
  'VirtualList',
]);
const MAX_NODES = 1_000_000;

function tagName(node: ts.JsxTagNameExpression): string | undefined {
  return ts.isIdentifier(node) ? node.text : undefined;
}

function isIntrinsic(name: string): boolean {
  return /^[a-z]/.test(name);
}

function lineOf(source: ts.SourceFile, node: ts.Node): number {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

function isAppearanceAttribute(name: string, owner?: string): boolean {
  return (
    APPEARANCE_ATTRIBUTES.has(name) ||
    (name === 'tone' && owner !== undefined && FILL_OWNERS.has(owner))
  );
}

function pixelDimension(
  attribute: ts.JsxAttribute
): ts.NumericLiteral | undefined {
  const written =
    attribute.initializer !== undefined &&
    ts.isJsxExpression(attribute.initializer)
      ? attribute.initializer.expression
      : undefined;
  return written !== undefined && ts.isNumericLiteral(written)
    ? written
    : undefined;
}

function isGlyphInternal(name: string, owner?: string): boolean {
  return (
    GLYPH_INTERNALS.has(name) && owner !== undefined && GLYPH_TAG.test(owner)
  );
}

function attributeViolation(
  source: ts.SourceFile,
  path: string,
  attribute: ts.JsxAttribute,
  owner?: string
): string | undefined {
  const name = attribute.name.getText(source);
  const at = `${path}:${lineOf(source, attribute)}`;
  if (isAppearanceAttribute(name, owner))
    return `${at}: appearance attribute "${name}" — say what it is (\`kind\` on Surface, \`shape\` on Pressable); the design system decides corners, edges and fills`;
  const dimension = DIMENSION_ATTRIBUTES.has(name)
    ? pixelDimension(attribute)
    : undefined;
  if (dimension !== undefined)
    return `${at}: pixel dimension "${name}={${dimension.text}}" — sizes are named steps (\`size="md"\`, \`height="row"\`); the design system owns the scale`;
  if (isGlyphInternal(name, owner))
    return `${at}: glyph attribute "${name}" — an icon takes \`size="xs | sm | md | lg | xl | 2xl | 3xl"\`, \`tone\` and \`bold\`; the design system decides its ink and stroke`;
  if (!RESTYLING_ATTRIBUTES.has(name)) return undefined;
  return `${at}: restyling attribute "${name}" — compose a design-system component and pick its props or variant; a new look is a new variant in @pkgs/ui-root-client-ts`;
}

function attributeViolations(
  source: ts.SourceFile,
  path: string,
  attributes: ts.JsxAttributes,
  owner?: string
): string[] {
  const out: string[] = [];
  for (const attribute of attributes.properties) {
    if (!ts.isJsxAttribute(attribute)) continue;
    const violation = attributeViolation(source, path, attribute, owner);
    if (violation !== undefined) out.push(violation);
  }
  return out;
}

function elementViolations(
  source: ts.SourceFile,
  path: string,
  node: ts.JsxOpeningElement | ts.JsxSelfClosingElement
): string[] {
  const name = tagName(node.tagName);
  const out =
    name !== undefined && isIntrinsic(name)
      ? [
          `${path}:${lineOf(source, node)}: raw element <${name}> — use a design-system component (Stack*, Grid, Surface, P / Text, H1–H6, Pressable, Button, Link, …)`,
        ]
      : [];
  return [
    ...out,
    ...attributeViolations(
      source,
      path,
      node.attributes,
      node.tagName.getText(source)
    ),
  ];
}

function childrenOf(node: ts.Node): ts.Node[] {
  const out: ts.Node[] = [];
  ts.forEachChild(node, (child) => {
    out.push(child);
  });
  return out;
}

// Pre-order syntax tree walk with an explicit stack and a node budget.
function nodesInOrder(source: ts.SourceFile): ts.Node[] {
  const pending: ts.Node[] = [source];
  const order: ts.Node[] = [];
  for (let step = 0; step < MAX_NODES; step++) {
    const node = pending.pop();
    if (node === undefined) return order;
    order.push(node);
    pending.push(...childrenOf(node).reverse());
  }
  if (pending.length === 0) return order;
  throw new RangeError(
    `${source.fileName} has more than ${MAX_NODES} syntax nodes`
  );
}

function nodeViolations(
  source: ts.SourceFile,
  path: string,
  node: ts.Node
): string[] {
  const out: string[] = [];
  if (ts.isImportSpecifier(node) && PIXEL_HELPERS.has(node.name.text)) {
    out.push(
      `${path}:${lineOf(source, node)}: "${node.name.text}" is the design system's own — a face, icon, dot, button or placeholder is sized by a named step (\`size="md"\`)`
    );
  }
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
    out.push(...elementViolations(source, path, node));
  }
  return out;
}

export function compositionViolations(
  file: CompositionSource
): readonly string[] {
  const source = ts.createSourceFile(
    file.path,
    file.text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const out: string[] = [];
  for (const node of nodesInOrder(source)) {
    out.push(...nodeViolations(source, file.path, node));
  }
  return out;
}
