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

function attributeViolations(
  source: ts.SourceFile,
  path: string,
  attributes: ts.JsxAttributes,
  owner?: string
): string[] {
  const out: string[] = [];
  for (const attribute of attributes.properties) {
    if (!ts.isJsxAttribute(attribute)) continue;
    const name = attribute.name.getText(source);
    if (
      APPEARANCE_ATTRIBUTES.has(name) ||
      (name === 'tone' && owner !== undefined && FILL_OWNERS.has(owner))
    ) {
      out.push(
        `${path}:${lineOf(source, attribute)}: appearance attribute "${name}" — say what it is (\`kind\` on Surface, \`shape\` on Pressable); the design system decides corners, edges and fills`
      );
      continue;
    }
    const written =
      attribute.initializer !== undefined &&
      ts.isJsxExpression(attribute.initializer)
        ? attribute.initializer.expression
        : undefined;
    if (
      DIMENSION_ATTRIBUTES.has(name) &&
      written !== undefined &&
      ts.isNumericLiteral(written)
    ) {
      out.push(
        `${path}:${lineOf(source, attribute)}: pixel dimension "${name}={${written.text}}" — sizes are named steps (\`size="md"\`, \`height="row"\`); the design system owns the scale`
      );
      continue;
    }
    if (
      GLYPH_INTERNALS.has(name) &&
      owner !== undefined &&
      GLYPH_TAG.test(owner)
    ) {
      out.push(
        `${path}:${lineOf(source, attribute)}: glyph attribute "${name}" — an icon takes \`size="xs | sm | md | lg | xl | 2xl | 3xl"\`, \`tone\` and \`bold\`; the design system decides its ink and stroke`
      );
      continue;
    }
    if (!RESTYLING_ATTRIBUTES.has(name)) continue;
    out.push(
      `${path}:${lineOf(source, attribute)}: restyling attribute "${name}" — compose a design-system component and pick its props or variant; a new look is a new variant in @pkgs/ui-root-client-ts`
    );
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
  const visit = (node: ts.Node): void => {
    if (ts.isImportSpecifier(node) && PIXEL_HELPERS.has(node.name.text)) {
      out.push(
        `${file.path}:${lineOf(source, node)}: "${node.name.text}" is the design system's own — a face, icon, dot, button or placeholder is sized by a named step (\`size="md"\`)`
      );
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      out.push(...elementViolations(source, file.path, node));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}
