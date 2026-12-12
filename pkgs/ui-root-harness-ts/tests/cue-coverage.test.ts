import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boundedWalk } from '@pkgs/async-root-shared-ts/bounded-iteration';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import ts from 'typescript';

const PACKAGES_ROOT = join(import.meta.dir, '..', '..');

const COVERED_PACKAGES = [
  'ui-root-client-ts',
  'game-coach-client-ts',
  'game-ui-client-ts',
  'space-ui-client-ts',
  'game-board-ui-client-ts',
  'battleship-board-client-ts',
  'quoridor-board-client-ts',
  'sokoban-board-client-ts',
  'hearts-board-client-ts',
] as const;

const GESTURE_PACKAGES: ReadonlySet<string> = new Set([
  'game-board-ui-client-ts',
  'battleship-board-client-ts',
  'quoridor-board-client-ts',
  'sokoban-board-client-ts',
  'hearts-board-client-ts',
]);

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

const GESTURE_HANDLERS: ReadonlySet<string> = new Set([
  'onPointerDown',
  'onPointerUp',
  'onPointerMove',
  'onTouchStart',
  'onTouchMove',
  'onTouchEnd',
  'onDragStart',
  'onDragEnd',
  'onKeyDown',
  'onKeyUp',
  'onWheel',
  'onContextMenu',
  'onDblClick',
]);

const GESTURE_EVENTS: ReadonlySet<string> = new Set([
  'click',
  'pointerdown',
  'pointerup',
  'pointermove',
  'touchstart',
  'touchmove',
  'touchend',
  'dragstart',
  'dragend',
  'drop',
  'keydown',
  'keyup',
  'wheel',
  'contextmenu',
  'dblclick',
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
  'ui-root-client-ts/speaking-avatar/index.tsx':
    'pressing the coach opens the settings dialog, whose ModalRoot plays modal-open',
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
  'ui-root-client-ts/speaking-avatar/index.tsx':
    'the head only opens Coach settings, a modal that plays modal-open as it appears; its mute Switch cues itself',
  'game-coach-client-ts/evaluation-graph/index.tsx':
    'a drag through the game would sound every move it passes, so scrubbing is silent',
  'game-board-ui-client-ts/direction-pad/index.tsx':
    'a press steers the game, which plays the cue of the move it makes',
  'game-board-ui-client-ts/trail-arena/index.tsx':
    'Light Cycles plays steer when the requested direction changes the rider’s heading',
  'game-board-ui-client-ts/trail-arena/parts.tsx':
    'rider activation delegates to the trail arena input toggle, which plays choose',
  'game-board-ui-client-ts/tile-board/index.tsx':
    'a step or a swipe is a committed move that the game cues from its position',
  'game-board-ui-client-ts/disc-drop-board/rack-gestures.tsx':
    'a dragged drop commits the move the game cues; pinch and pan only move the view',
  'game-board-ui-client-ts/paddle-court-input.ts':
    'steering is continuous input to the game, which cues each hit and point',
  'game-board-ui-client-ts/paddle-court/inspection.tsx':
    'pan and pinch only move the view, and its zoom buttons are design-system buttons that cue themselves',
  'game-board-ui-client-ts/path-grid-board/index.tsx':
    'a stroke is the game move that its own cue answers when it lands, so the trace itself stays silent',
  'game-board-ui-client-ts/path-grid-board/viewport.ts':
    'zooming and panning the board only move the view',
  'game-board-ui-client-ts/path-grid-pointer.ts':
    'the trace hands each cell to the game, which cues the stroke it commits; Escape only abandons it',
  'game-board-ui-client-ts/word-tile-board/word-tile-navigation.tsx':
    'pan and pinch only move the view; the tile drag it hosts is cued by TileRack where it drops',
  'game-board-ui-client-ts/word-tile-board/word-tile-overview.tsx':
    'the button opens a surface that plays modal-open as it appears',
  'game-board-ui-client-ts/trail-arena/index.tsx':
    'a hidden steer button turns a rider, which the Light Cycles game answers with its own steer cue',
  'game-board-ui-client-ts/trail-arena/parts.tsx':
    'a rider press calls the follow toggle of trailArenaInput, which plays choose where the camera switches',
  'sokoban-board-client-ts/gestures.ts':
    'the game cues committed moves and the board owner cues view or seat changes. Cancelled contacts stay silent',
  'sokoban-board-client-ts/view-tools.tsx':
    'keyboard and assistive clicks dispatch the same square action as a tap, so only the action owner plays its cue',
  'battleship-board-client-ts/navigable-grid/bind.ts':
    'pan, pinch, wheel and zoom keys only move the view; a ship drag is handed to the setup, which voices where it lands',
  'quoridor-board-client-ts/surface.tsx':
    'a pawn step or drop is a committed move the game cues; a wall, a refusal and the magnifier are voiced by the Quoridor board that owns them, and pan, pinch and keys only move the view',
  'quoridor-board-client-ts/wall-tray.tsx':
    'a carried wall is dropped onto the Quoridor board, which voices the wall it proposes or places; picking a wall up is silent',
  'hearts-board-client-ts/input.ts':
    'a dragged card is dropped by clicking it, which the card table voices; pan, pinch, wheel and zoom keys only move the view',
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

function parseText(file: string, text: string): ts.SourceFile {
  return ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
}

function parse(file: string): ts.SourceFile {
  return parseText(
    file,
    readFileSync(join(PACKAGES_ROOT, splitPackage(file)), 'utf8')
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

function handlerNames(gesture: boolean): ReadonlySet<string> {
  return gesture
    ? new Set([...INTERACTION_HANDLERS, ...GESTURE_HANDLERS])
    : INTERACTION_HANDLERS;
}

function attributesConsumedHere(
  source: ts.SourceFile,
  names: ReadonlySet<string>
): string[] {
  const passThrough = new Set([
    ...relativeImports(source),
    ...localComponents(source),
  ]);
  const found: string[] = [];
  walk(source, (node) => {
    if (!ts.isJsxAttribute(node)) return;
    if (!names.has(node.name.getText())) return;
    const tag = openingTag(node);
    const consumed =
      tag !== undefined &&
      (isIntrinsic(tag) || !passThrough.has(rootIdentifier(tag)));
    if (consumed) found.push(`${node.name.getText()} on <${tag.getText()}>`);
  });
  return found;
}

function listenedEvent(node: ts.Node): string | undefined {
  if (!ts.isCallExpression(node)) return undefined;
  const callee = node.expression;
  if (
    !ts.isPropertyAccessExpression(callee) ||
    callee.name.text !== 'addEventListener'
  )
    return undefined;
  const event = node.arguments[0];
  return event !== undefined &&
    ts.isStringLiteralLike(event) &&
    GESTURE_EVENTS.has(event.text)
    ? event.text
    : undefined;
}

function listenersAttachedHere(source: ts.SourceFile): string[] {
  const found: string[] = [];
  walk(source, (node) => {
    const event = listenedEvent(node);
    if (event !== undefined) found.push(`addEventListener('${event}')`);
  });
  return found;
}

function handlersConsumedHere(
  source: ts.SourceFile,
  gesture: boolean
): string[] {
  const attributes = attributesConsumedHere(source, handlerNames(gesture));
  return gesture
    ? [...attributes, ...listenersAttachedHere(source)]
    : attributes;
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
  return auditSource(file, parse(file));
}

function auditSource(file: string, source: ts.SourceFile): Audit {
  const gesture = GESTURE_PACKAGES.has(file.split('/')[0] ?? '');
  return {
    file,
    handlers: handlersConsumedHere(source, gesture),
    cued: callsUiCue(source),
  };
}

const AUDITS = productionSources().map(audit);

describe('the design system and the boards play a cue for every interaction they consume', () => {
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

  test('the scan sees the pointer, key and listener gestures of a board package', () => {
    const handlersOf = (file: string) =>
      AUDITS.find((entry) => entry.file === file)?.handlers ?? [];
    expect(
      handlersOf('game-board-ui-client-ts/direction-pad/index.tsx')
    ).toContain('onPointerDown on <SdkButton>');
    expect(
      handlersOf('game-board-ui-client-ts/tile-board/index.tsx')
    ).toContain('onKeyDown on <div>');
    expect(
      handlersOf('game-board-ui-client-ts/disc-drop-board/rack-gestures.tsx')
    ).toContain("addEventListener('pointerdown')");
  });
});

describe('the boards of single games are scanned like the shared ones', () => {
  test('the scan sees the gestures of the battleship, quoridor, sokoban and hearts boards', () => {
    const handlersOf = (file: string) =>
      AUDITS.find((entry) => entry.file === file)?.handlers ?? [];
    expect(
      handlersOf('battleship-board-client-ts/navigable-grid/bind.ts')
    ).toContain("addEventListener('pointerdown')");
    expect(handlersOf('quoridor-board-client-ts/surface.tsx')).toContain(
      "addEventListener('click')"
    );
    expect(handlersOf('sokoban-board-client-ts/gestures.ts')).toContain(
      "addEventListener('pointerup')"
    );
    expect(handlersOf('sokoban-board-client-ts/view-tools.tsx')).toContain(
      'onClick on <button>'
    );
    expect(handlersOf('hearts-board-client-ts/input.ts')).toContain(
      "addEventListener('pointerup')"
    );
  });

  test('a fresh pointer handler in one of those boards is flagged until it cues', () => {
    const unvoiced = auditSource(
      'sokoban-board-client-ts/fresh.tsx',
      parseText(
        'fresh.tsx',
        "export const bind = (board: HTMLElement) => board.addEventListener('pointerdown', () => {});"
      )
    );
    expect(unvoiced.handlers).toEqual(["addEventListener('pointerdown')"]);
    expect(unvoiced.cued).toBe(false);
    const voiced = auditSource(
      'sokoban-board-client-ts/fresh.tsx',
      parseText(
        'fresh.tsx',
        "const cue = useUiCue(); export const bind = (board: HTMLElement) => board.addEventListener('pointerdown', () => cue('tick'));"
      )
    );
    expect(voiced.cued).toBe(true);
  });
});
