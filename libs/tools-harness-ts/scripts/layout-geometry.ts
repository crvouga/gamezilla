import ts from 'typescript';
import { walkSyntax } from './bounded-walk';
import type { StabilitySource } from './layout-stability';

const LAYOUT_PROPERTY =
  /^(?:all|(?:(?:min|max)-)?(?:width|height|inline-size|block-size)|top|right|bottom|left|inset(?:-.+)?|margin(?:-.+)?|padding(?:-.+)?|border(?:-.+)?-width|border-width|font(?:-.+)?|line-height|letter-spacing|word-spacing|(?:row-|column-)?gap|grid(?:-.+)?|flex(?:-.+)?|display|position|float|columns|zoom)$/;

const MEDIA = new Set(['img', 'video', 'iframe', 'embed', 'object']);

const MONITOR_NAMES = new Set(['__layoutStability', '__reportLayoutStability']);

const MEASUREMENT_GLOBALS = new Set(['PerformanceObserver', 'LayoutShift']);

const MONITOR_OWNERS =
  /^(?:pkgs\/layout-stability-shared-ts\/|pkgs\/ui-root-harness-ts\/(?:tests\/storybook\/layout-stability\.checks\.ts$|tests\/layout-stability-fixtures\/|tests\/storybook\/connect-four\/performance\/)|libs\/tools-harness-ts\/scripts\/layout-geometry)/;

const TAILWIND_LAYOUT_TRANSITION =
  /(?:^|\s)(?:\S+:)?transition-(?:all\b|\[([^\]]+)\])/g;

const STORY_CHECKS = /^pkgs\/ui-root-harness-ts\/tests\/storybook\//;

const FIXTURE_NAMES = new Set(['layoutStability', 'layoutObserver']);

function kebab(name: string): string {
  return name.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function movesLayout(property: string): boolean {
  return LAYOUT_PROPERTY.test(kebab(property.trim()));
}

function lineAt(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

function blankComments(css: string): string {
  return css.replaceAll(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replaceAll(/[^\n]/g, ' ')
  );
}

function transitionedProperties(value: string): readonly string[] {
  return value
    .replaceAll(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g, '')
    .split(',')
    .flatMap((part) => part.trim().split(/\s+/).slice(0, 1));
}

function transitionViolations(
  file: StabilitySource,
  css: string
): readonly string[] {
  return [
    ...css.matchAll(/(?<![-\w])transition(?:-property)?\s*:\s*([^;{}]+)/g),
  ].flatMap((found) =>
    transitionedProperties(found[1] ?? '')
      .filter(movesLayout)
      .map(
        (property) =>
          `${file.path}:${lineAt(css, found.index)}: a transition of \`${property}\` lays the page out again on every frame — animate transform or opacity`
      )
  );
}

function blockEnd(css: string, open: number): number {
  let depth = 0;
  for (let at = open; at < css.length; at++) {
    if (css[at] === '{') depth++;
    if (css[at] === '}') depth--;
    if (depth === 0) return at;
  }
  return css.length;
}

function atBlocks(
  css: string,
  rule: string
): readonly { readonly at: number; readonly body: string }[] {
  return [...css.matchAll(new RegExp(`@${rule}\\b[^{;]*\\{`, 'g'))].map(
    (found) => ({
      at: found.index,
      body: css.slice(
        found.index + found[0].length,
        blockEnd(css, found.index + found[0].length - 1)
      ),
    })
  );
}

function keyframeViolations(
  file: StabilitySource,
  css: string
): readonly string[] {
  return atBlocks(css, 'keyframes').flatMap(({ at, body }) =>
    [...body.matchAll(/(?:^|[{;])\s*([a-z-]+)\s*:/g)]
      .map((found) => found[1] ?? '')
      .filter((property) => property !== 'display' && movesLayout(property))
      .map(
        (property) =>
          `${file.path}:${lineAt(css, at)}: an animation of \`${property}\` lays the page out again on every frame — animate transform or opacity`
      )
  );
}

function fontFaceViolations(
  file: StabilitySource,
  css: string
): readonly string[] {
  return atBlocks(css, 'font-face')
    .filter(({ body }) => !/font-display\s*:\s*optional\b/.test(body))
    .map(
      ({ at }) =>
        `${file.path}:${lineAt(css, at)}: a font without \`font-display: optional\` can replace text that is already laid out`
    );
}

function styleViolations(file: StabilitySource): readonly string[] {
  const css = blankComments(file.text);
  return [
    ...transitionViolations(file, css),
    ...keyframeViolations(file, css),
    ...fontFaceViolations(file, css),
  ];
}

type Place = { readonly file: StabilitySource; readonly source: ts.SourceFile };

function located(place: Place, node: ts.Node, problem: string): string {
  const line =
    place.source.getLineAndCharacterOfPosition(node.getStart(place.source))
      .line + 1;
  return `${place.file.path}:${String(line)}: ${problem}`;
}

function propertyName(node: ts.Node): string | undefined {
  if (!ts.isPropertyAssignment(node) && !ts.isShorthandPropertyAssignment(node))
    return undefined;
  return ts.isComputedPropertyName(node.name) ? undefined : node.name.text;
}

function attributeNamed(
  attributes: ts.JsxAttributes,
  name: string
): ts.JsxAttribute | undefined {
  return attributes.properties.find(
    (attribute): attribute is ts.JsxAttribute =>
      ts.isJsxAttribute(attribute) && attribute.name.getText() === name
  );
}

function styleSizes(attributes: ts.JsxAttributes): ReadonlySet<string> {
  const initializer = attributeNamed(attributes, 'style')?.initializer;
  const style =
    initializer !== undefined && ts.isJsxExpression(initializer)
      ? initializer.expression
      : undefined;
  if (style === undefined || !ts.isObjectLiteralExpression(style))
    return new Set();
  return new Set(
    style.properties
      .map(propertyName)
      .filter((name): name is string => name !== undefined)
  );
}

function holdsItsSize(attributes: ts.JsxAttributes): boolean {
  const styled = styleSizes(attributes);
  return ['width', 'height'].every(
    (size) => attributeNamed(attributes, size) !== undefined || styled.has(size)
  );
}

function mediaProblem(place: Place, node: ts.Node): string | undefined {
  if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node))
    return undefined;
  const tag = node.tagName.getText(place.source);
  if (!MEDIA.has(tag) || holdsItsSize(node.attributes)) return undefined;
  return located(
    place,
    node,
    `<${tag}> has no size until it loads — give it both \`width\` and \`height\`, or use the design system's Image, Illustration or EmbeddedFrame`
  );
}

function stringText(node: ts.Node): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    return node.text;
  if (
    ts.isTemplateHead(node) ||
    ts.isTemplateMiddle(node) ||
    ts.isTemplateTail(node)
  )
    return node.text;
  return undefined;
}

function classProblem(place: Place, node: ts.Node): string | undefined {
  const text = stringText(node);
  if (text === undefined) return undefined;
  const moving = [...text.matchAll(TAILWIND_LAYOUT_TRANSITION)].find(
    (found) => found[1] === undefined || found[1].split(',').some(movesLayout)
  );
  return moving === undefined
    ? undefined
    : located(
        place,
        node,
        `\`${moving[0].trim()}\` lays the page out again on every frame — transition transform, opacity or colors`
      );
}

function objectKeys(node: ts.Node): readonly string[] {
  const keys: string[] = [];
  walkSyntax(node, (inner) => {
    const name = propertyName(inner);
    if (name !== undefined) keys.push(name);
  });
  return keys;
}

function animateProblem(place: Place, node: ts.Node): string | undefined {
  if (
    !ts.isCallExpression(node) ||
    !ts.isPropertyAccessExpression(node.expression) ||
    node.expression.name.text !== 'animate'
  )
    return undefined;
  const frames = node.arguments[0];
  const moving =
    frames === undefined ? undefined : objectKeys(frames).find(movesLayout);
  return moving === undefined
    ? undefined
    : located(
        place,
        node,
        `animating \`${moving}\` lays the page out again on every frame — animate transform or opacity`
      );
}

function fontProblem(place: Place, node: ts.Node): string | undefined {
  const added =
    ts.isNewExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'FontFace';
  return added
    ? located(
        place,
        node,
        'a font added from script arrives after text is laid out — register it in @pkgs/ui-root-client-ts/fonts'
      )
    : undefined;
}

function isAssignment(node: ts.Node): node is ts.BinaryExpression {
  return (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.EqualsToken
  );
}

function assignedName(node: ts.Node): string | undefined {
  if (!isAssignment(node)) return undefined;
  if (ts.isPropertyAccessExpression(node.left)) return node.left.name.text;
  return ts.isIdentifier(node.left) ? node.left.text : undefined;
}

function tampersWithMeasurement(node: ts.Node): boolean {
  const assigned = assignedName(node);
  if (assigned !== undefined) return MEASUREMENT_GLOBALS.has(assigned);
  if (!ts.isCallExpression(node)) return false;
  const called = node.expression.getText();
  return (
    /^(?:Object|Reflect)\.(?:defineProperty|set|deleteProperty)$/.test(
      called
    ) &&
    node.arguments.some((argument) =>
      MEASUREMENT_GLOBALS.has(stringText(argument) ?? '')
    )
  );
}

function tamperProblem(place: Place, node: ts.Node): string | undefined {
  if (MONITOR_OWNERS.test(place.file.path)) return undefined;
  const named = MONITOR_NAMES.has(stringText(node) ?? '');
  return named || tampersWithMeasurement(node)
    ? located(
        place,
        node,
        'the layout stability monitor cannot be reached, replaced or switched off outside @pkgs/layout-stability-shared-ts'
      )
    : undefined;
}

function importsValue(node: ts.ImportDeclaration): boolean {
  const clause = node.importClause;
  if (clause === undefined) return true;
  if (clause.isTypeOnly) return false;
  if (clause.name !== undefined) return true;
  const bindings = clause.namedBindings;
  return (
    bindings === undefined ||
    ts.isNamespaceImport(bindings) ||
    bindings.elements.some((element) => !element.isTypeOnly)
  );
}

function runnerProblem(place: Place, node: ts.Node): string | undefined {
  if (!STORY_CHECKS.test(place.file.path)) return undefined;
  const runner =
    ts.isImportDeclaration(node) &&
    /^(?:@playwright\/test|playwright(?:-core)?)$/.test(
      stringText(node.moduleSpecifier) ?? ''
    ) &&
    importsValue(node);
  if (runner)
    return located(
      place,
      node,
      'a browser check takes `test` and `expect` from storybook/browser-test, which fails it on any layout shift'
    );
  const name = propertyName(node);
  return name !== undefined && FIXTURE_NAMES.has(name)
    ? located(place, node, `the \`${name}\` fixture cannot be replaced`)
    : undefined;
}

const PRODUCT_PROBLEMS = [
  mediaProblem,
  classProblem,
  animateProblem,
  fontProblem,
] as const;

const EVERYWHERE_PROBLEMS = [tamperProblem, runnerProblem] as const;

function scriptViolations(
  file: StabilitySource,
  product: boolean
): readonly string[] {
  const source = ts.createSourceFile(
    file.path,
    file.text,
    ts.ScriptTarget.Latest,
    true,
    file.path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const place: Place = { file, source };
  const problems = product
    ? [...PRODUCT_PROBLEMS, ...EVERYWHERE_PROBLEMS]
    : EVERYWHERE_PROBLEMS;
  const out: string[] = [];
  walkSyntax(source, (node) => {
    for (const problem of problems) {
      const found = problem(place, node);
      if (found !== undefined) out.push(found);
    }
  });
  return out;
}

const CLIENT_SOURCE = /^(?:apps|libs|pkgs)\/[^/]+\/(?:src|[^/]+\.css$)/;

const TEST_SOURCE =
  /(^|\/)(?:tests|stories)\/|\.(?:test|stories|example)\.tsx?$/;

export function layoutGeometryViolations(
  files: readonly StabilitySource[]
): readonly string[] {
  return files.flatMap((file) => {
    if (file.path.endsWith('.css'))
      return TEST_SOURCE.test(file.path) ? [] : styleViolations(file);
    const product =
      CLIENT_SOURCE.test(file.path) && !TEST_SOURCE.test(file.path);
    return scriptViolations(file, product);
  });
}
