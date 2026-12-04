import ts from 'typescript';
import type { PackageKind } from './package-kind';
import { isComposer } from './package-kind';
import type { Report } from './pattern-shared';
import { STYLE_ATTRIBUTES, Z_INDEX_NAMES } from './pattern-vocabulary';

type JsxName = {
  readonly namespace: string | undefined;
  readonly local: string;
};

function jsxName(name: ts.JsxAttributeName): JsxName {
  if (ts.isJsxNamespacedName(name))
    return { namespace: name.namespace.text, local: name.name.text };
  return { namespace: undefined, local: name.text };
}

function isIntrinsicTag(tag: ts.JsxTagNameExpression): boolean {
  if (ts.isIdentifier(tag)) return /^[a-z]/.test(tag.text);
  return ts.isJsxNamespacedName(tag);
}

function tagText(tag: ts.JsxTagNameExpression): string {
  return tag.getText();
}

export function checkJsx(
  node: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
  kind: PackageKind,
  report: Report
): void {
  const intrinsic = isIntrinsicTag(node.tagName);
  if (intrinsic && isComposer(kind))
    report(
      node.getStart(),
      'intrinsic-element',
      `intrinsic element <${tagText(node.tagName)}>; compose a design-system component`
    );
  for (const attribute of node.attributes.properties) {
    if (!ts.isJsxSpreadAttribute(attribute))
      checkJsxAttribute(attribute, kind, report);
    else if (intrinsic && kind === 'ui')
      report(
        attribute.getStart(),
        'rest-spread',
        `spread onto <${tagText(node.tagName)}>; pass each allowed attribute by name`
      );
  }
}

function checkJsxAttribute(
  attribute: ts.JsxAttribute,
  kind: PackageKind,
  report: Report
): void {
  if (!isComposer(kind)) return;
  const name = jsxName(attribute.name);
  if (STYLE_ATTRIBUTES.has(name.namespace ?? name.local))
    report(
      attribute.getStart(),
      'style-attribute',
      `styling attribute \`${attribute.name.getText()}\``
    );
  checkJsxReference(attribute, name, report);
  if (isNumericZIndex(attribute, name))
    report(attribute.getStart(), 'raw-visual-value', 'numeric z-index');
}

function checkJsxReference(
  attribute: ts.JsxAttribute,
  name: JsxName,
  report: Report
): void {
  if (name.namespace === undefined && name.local === 'ref')
    report(
      attribute.getStart(),
      'dom-ref',
      'DOM `ref`; use a focus, scroll or measure API of the design system'
    );
  if (name.namespace === 'use')
    report(
      attribute.getStart(),
      'dom-ref',
      `directive \`${attribute.name.getText()}\` reaches the DOM element`
    );
}

function isNumericZIndex(attribute: ts.JsxAttribute, name: JsxName): boolean {
  const initializer = attribute.initializer;
  return (
    name.namespace === undefined &&
    Z_INDEX_NAMES.has(name.local) &&
    initializer !== undefined &&
    ts.isJsxExpression(initializer) &&
    initializer.expression !== undefined &&
    ts.isNumericLiteral(initializer.expression)
  );
}
