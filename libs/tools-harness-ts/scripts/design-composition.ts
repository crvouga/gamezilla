import ts from 'typescript';

export type CompositionSource = {
  readonly path: string;
  readonly text: string;
};

const RESTYLING_ATTRIBUTES = new Set(['class', 'style']);
const APPEARANCE_ATTRIBUTES = new Set(['radius', 'border']);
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
  return [...out, ...attributeViolations(source, path, node.attributes, name)];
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
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      out.push(...elementViolations(source, file.path, node));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}
