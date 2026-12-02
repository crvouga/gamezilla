import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boundedWalk } from '@pkgs/async-root-shared-ts/bounded-iteration';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import ts from 'typescript';

const PACKAGES_ROOT = join(import.meta.dir, '..', '..');

const COVERED_PACKAGES = [
  'ui-root-client-ts',
  'game-ui-client-ts',
  'space-ui-client-ts',
] as const;

const DESIGN_SYSTEM_PREFIX = '@pkgs/ui-root-client-ts/';

const INTERACTION_HANDLERS: ReadonlySet<string> = new Set([
  'onClick',
  'onPress',
  'onChange',
  'onInput',
  'onChangeText',
  'onCheckedChange',
  'onValueChange',
  'onValueCommit',
  'onPressedChange',
  'onOpenChange',
  'onSelect',
  'onPick',
  'onPageChange',
  'onToggle',
  'onDrop',
  'onReject',
  'onAction',
  'onActivate',
  'onSubmit',
]);

const SILENT: Readonly<Record<string, string>> = {
  'ui-root-client-ts/combobox-list/index.tsx':
    'an option press is cued by the Combobox controller (picker-select) that owns the pick',
  'ui-root-client-ts/select-options/index.tsx':
    'an option press is cued by Select (picker-select) that owns the pick',
  'ui-root-client-ts/command-palette-row/index.tsx':
    'a row press is cued by CommandPalette (pick) where the command is invoked',
  'ui-root-client-ts/floating-menu-parts/index.tsx':
    'an item press is cued by FloatingMenu (pick) where the row is run',
  'ui-root-client-ts/overflow-menu-button/index.tsx':
    'the trigger only opens the FloatingMenu, which plays menu-open as it appears',
  'ui-root-client-ts/popover/index.tsx':
    'opening is cued by the presence it mounts with (menu-open); dismissing is silent',
  'ui-root-client-ts/focus-trap/index.tsx':
    'the dialog closing is cued by the ModalRoot presence (modal-close)',
  'ui-root-client-ts/modal-backdrop/index.tsx':
    'a scrim press closes the modal, which plays modal-close as it leaves',
  'ui-root-client-ts/tooltip/index.tsx': 'hover and focus are silent by policy',
  'ui-root-client-ts/text-input/index.tsx': 'typing is silent by policy',
  'ui-root-client-ts/textarea/index.tsx': 'typing is silent by policy',
  'ui-root-client-ts/code-editor/index.tsx': 'typing is silent by policy',
  'ui-root-client-ts/form/index.tsx':
    'the submit button is a Button, which cues the press that submits',
  'ui-root-client-ts/form-screen/index.tsx':
    'the submit button is a Button, which cues the press that submits',
  'ui-root-client-ts/test-command-probe/index.tsx':
    'a test-only probe that is never mounted in the product',
};

function productionSources(): string[] {
  return COVERED_PACKAGES.flatMap(packageSources).sort();
}

function packageSources(pkg: string): string[] {
  const root = join(PACKAGES_ROOT, pkg, 'src');
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .map((file) => `${pkg}/${slashPath(file)}`)
    .filter((file) => /\.tsx?$/.test(file))
    .filter((file) => !/\.(stories|example|test)\.tsx?$/.test(file))
    .filter((file) => !file.endsWith('.d.ts'));
}

function splitPackage(file: string): string {
  const [pkg = '', ...rest] = file.split('/');
  return join(pkg, 'src', ...rest);
}

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(
    file,
    readFileSync(join(PACKAGES_ROOT, splitPackage(file)), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
}

function rootIdentifier(tag: ts.JsxTagNameExpression): string {
  return tag.getText().split('.')[0] ?? '';
}

function isDesignSystemModule(specifier: string): boolean {
  return (
    specifier.startsWith('.') || specifier.startsWith(DESIGN_SYSTEM_PREFIX)
  );
}

function relativeImports(source: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const specifier = statement.moduleSpecifier;
    const clause = statement.importClause;
    if (!ts.isStringLiteral(specifier) || !isDesignSystemModule(specifier.text))
      continue;
    if (clause?.name !== undefined) names.add(clause.name.text);
    const bindings = clause?.namedBindings;
    if (bindings !== undefined && ts.isNamedImports(bindings))
      for (const element of bindings.elements) names.add(element.name.text);
  }
  return names;
}

function localComponents(source: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  for (const statement of source.statements) {
    if (!ts.isFunctionDeclaration(statement)) continue;
    const name = statement.name?.text;
    if (name !== undefined && /^[A-Z]/.test(name)) names.add(name);
  }
  return names;
}

function openingTag(
  attribute: ts.JsxAttribute
): ts.JsxTagNameExpression | undefined {
  const element = attribute.parent.parent;
  return ts.isJsxOpeningElement(element) || ts.isJsxSelfClosingElement(element)
    ? element.tagName
    : undefined;
}

function isIntrinsic(tag: ts.JsxTagNameExpression): boolean {
  return ts.isIdentifier(tag) && /^[a-z]/.test(tag.text);
}

const WALK_LIMIT = 500_000;

function childrenOf(node: ts.Node): ts.Node[] {
  const children: ts.Node[] = [];
  ts.forEachChild(node, (child) => {
    children.push(child);
  });
  return children;
}

function walk(root: ts.Node, visit: (node: ts.Node) => void): void {
  boundedWalk([root], childrenOf, visit, WALK_LIMIT);
}

function handlersConsumedHere(source: ts.SourceFile): string[] {
  const passThrough = new Set([
    ...relativeImports(source),
    ...localComponents(source),
  ]);
  const found: string[] = [];
  walk(source, (node) => {
    if (!ts.isJsxAttribute(node)) return;
    if (!INTERACTION_HANDLERS.has(node.name.getText())) return;
    const tag = openingTag(node);
    const consumed =
      tag !== undefined &&
      (isIntrinsic(tag) || !passThrough.has(rootIdentifier(tag)));
    if (consumed) found.push(`${node.name.getText()} on <${tag.getText()}>`);
  });
  return found;
}

function callsUiCue(source: ts.SourceFile): boolean {
  let found = false;
  walk(source, (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'useUiCue'
    )
      found = true;
  });
  return found;
}

type Audit = {
  readonly file: string;
  readonly handlers: readonly string[];
  readonly cued: boolean;
};

function audit(file: string): Audit {
  const source = parse(file);
  return {
    file,
    handlers: handlersConsumedHere(source),
    cued: callsUiCue(source),
  };
}

const AUDITS = productionSources().map(audit);

describe('the design system plays a cue for every interaction it consumes', () => {
  test('a file that attaches an interaction handler to a native or SDK element cues it or is silent on purpose', () => {
    const uncovered = AUDITS.filter(
      (entry) =>
        entry.handlers.length > 0 &&
        !entry.cued &&
        SILENT[entry.file] === undefined
    ).map((entry) => `${entry.file}: ${entry.handlers.join(', ')}`);
    expect(uncovered).toEqual([]);
  });

  test('every silent entry still attaches a handler, names a reason and is not already cued', () => {
    const byFile = new Map(AUDITS.map((entry) => [entry.file, entry]));
    const stale = Object.entries(SILENT)
      .filter(([file, reason]) => {
        const entry = byFile.get(file);
        return (
          entry === undefined ||
          entry.handlers.length === 0 ||
          entry.cued ||
          reason.trim().length < 20
        );
      })
      .map(([file]) => file);
    expect(stale).toEqual([]);
  });

  test('the scan sees the handlers it exists to find', () => {
    const consumed = AUDITS.filter((entry) => entry.handlers.length > 0);
    expect(consumed.length).toBeGreaterThan(30);
    const switchEntry = AUDITS.find(
      (entry) => entry.file === 'ui-root-client-ts/switch/index.tsx'
    );
    expect(switchEntry?.handlers).toEqual(['onCheckedChange on <SdkSwitch>']);
    expect(switchEntry?.cued).toBe(true);
  });
});
