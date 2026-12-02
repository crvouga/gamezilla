import ts from 'typescript';
import { walkSyntaxTree } from './source-imports';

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
  'skeletonPixels',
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

function tagName(node: ts.JsxTagNameExpression): string | undefined {
  return ts.isIdentifier(node) ? node.text : undefined;
}

function isIntrinsic(name: string): boolean {
  return /^[a-z]/.test(name);
}

function lineOf(source: ts.SourceFile, node: ts.Node): number {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

type AttributeReason = (
  name: string,
  written: ts.Expression | undefined,
  owner: string | undefined
) => string | undefined;

function appearanceReason(
  name: string,
  _written: ts.Expression | undefined,
  owner: string | undefined
): string | undefined {
  if (
    APPEARANCE_ATTRIBUTES.has(name) ||
    (name === 'tone' && owner !== undefined && FILL_OWNERS.has(owner))
  )
    return `appearance attribute "${name}" — say what it is (\`kind\` on Surface, \`shape\` on Pressable); the design system decides corners, edges and fills`;
  return undefined;
}

function dimensionReason(
  name: string,
  written: ts.Expression | undefined,
  _owner: string | undefined
): string | undefined {
  if (
    DIMENSION_ATTRIBUTES.has(name) &&
    written !== undefined &&
    ts.isNumericLiteral(written)
  )
    return `pixel dimension "${name}={${written.text}}" — sizes are named steps (\`size="md"\`, \`height="row"\`); the design system owns the scale`;
  return undefined;
}

function glyphReason(
  name: string,
  _written: ts.Expression | undefined,
  owner: string | undefined
): string | undefined {
  if (GLYPH_INTERNALS.has(name) && owner !== undefined && GLYPH_TAG.test(owner))
    return `glyph attribute "${name}" — an icon takes \`size="xs | sm | md | lg | xl | 2xl | 3xl"\`, \`tone\` and \`bold\`; the design system decides its ink and stroke`;
  return undefined;
}

function restylingReason(
  name: string,
  _written: ts.Expression | undefined,
  _owner: string | undefined
): string | undefined {
  if (!RESTYLING_ATTRIBUTES.has(name)) return undefined;
  return `restyling attribute "${name}" — compose a design-system component and pick its props or variant; a new look is a new variant in @pkgs/ui-root-client-ts`;
}

const ATTRIBUTE_REASONS: readonly AttributeReason[] = [
  appearanceReason,
  dimensionReason,
  glyphReason,
  restylingReason,
];

function attributeReason(
  name: string,
  written: ts.Expression | undefined,
  owner: string | undefined
): string | undefined {
  for (const reason of ATTRIBUTE_REASONS) {
    const found = reason(name, written, owner);
    if (found !== undefined) return found;
  }
  return undefined;
}

function writtenValue(attribute: ts.JsxAttribute): ts.Expression | undefined {
  const initializer = attribute.initializer;
  return initializer !== undefined && ts.isJsxExpression(initializer)
    ? initializer.expression
    : undefined;
}

function attributeViolations(
  source: ts.SourceFile,
  path: string,
  attributes: ts.JsxAttributes,
  owner?: string
): string[] {
  return attributes.properties.flatMap((attribute) => {
    if (!ts.isJsxAttribute(attribute)) return [];
    const reason = attributeReason(
      attribute.name.getText(source),
      writtenValue(attribute),
      owner
    );
    return reason === undefined
      ? []
      : [`${path}:${lineOf(source, attribute)}: ${reason}`];
  });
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

function helperImportViolation(
  source: ts.SourceFile,
  path: string,
  node: ts.Node
): string[] {
  if (!ts.isImportSpecifier(node) || !PIXEL_HELPERS.has(node.name.text))
    return [];
  return [
    `${path}:${lineOf(source, node)}: "${node.name.text}" is the design system's own — a face, icon, dot, button or placeholder is sized by a named step (\`size="md"\`)`,
  ];
}

function nodeViolations(
  source: ts.SourceFile,
  path: string,
  node: ts.Node
): string[] {
  const isElement =
    ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node);
  return [
    ...helperImportViolation(source, path, node),
    ...(isElement ? elementViolations(source, path, node) : []),
  ];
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
  walkSyntaxTree(source, (node) => {
    out.push(...nodeViolations(source, file.path, node));
  });
  return out;
}
