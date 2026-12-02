import ts from 'typescript';
import { DESIGN_SYSTEM_PACKAGES } from './design-vocabulary';
import { isProductionSource } from './production-source';

export type PlatformSource = { readonly path: string; readonly text: string };

type Rule = {
  readonly id: string;
  readonly message: string;
  readonly instead: string;
  readonly owners: readonly string[];
  readonly adapters?: boolean;
  readonly find: (source: ts.SourceFile) => readonly ts.Node[];
};

const GLOBAL_ROOTS = new Set(['window', 'globalThis', 'self']);
const GLOBAL_RECEIVERS = new Set([
  'window',
  'globalThis',
  'self',
  'document',
  'visualViewport',
  'screen',
  'screen.orientation',
]);

function lineOf(source: ts.SourceFile, node: ts.Node): number {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

function accessChain(node: ts.Node): string | undefined {
  const names: string[] = [];
  const pending: ts.Node[] = [node];
  for (const current of pending) {
    if (ts.isIdentifier(current))
      return [current.text, ...names.reverse()].join('.');
    if (!ts.isPropertyAccessExpression(current)) return undefined;
    names.push(current.name.text);
    pending.push(current.expression);
  }
  return undefined;
}

function globalChain(node: ts.Node): string | undefined {
  const chain = accessChain(node);
  if (chain === undefined) return undefined;
  const [root, ...rest] = chain.split('.');
  return root !== undefined && GLOBAL_ROOTS.has(root) && rest.length > 0
    ? rest.join('.')
    : chain;
}

/** Visits every node in source order (parents before their children), without recursion. */
function walk(source: ts.SourceFile, visit: (node: ts.Node) => void): void {
  const nodes: ts.Node[] = [source];
  for (const node of nodes)
    ts.forEachChild(node, (child) => {
      nodes.push(child);
    });
  const ordered = nodes
    .map((node) => ({ node, start: node.getStart(source) }))
    .sort((a, b) => a.start - b.start);
  for (const { node } of ordered) visit(node);
}

function collect(
  source: ts.SourceFile,
  matches: (node: ts.Node) => boolean
): readonly ts.Node[] {
  const out: ts.Node[] = [];
  walk(source, (node) => {
    if (matches(node)) out.push(node);
  });
  return out;
}

function bindingNames(name: ts.BindingName, into: Set<string>): void {
  const pending: ts.BindingName[] = [name];
  for (const current of pending) {
    if (ts.isIdentifier(current)) {
      into.add(current.text);
      continue;
    }
    for (const element of current.elements) {
      if (ts.isBindingElement(element)) pending.push(element.name);
    }
  }
}

function declaredNames(source: ts.SourceFile): ReadonlySet<string> {
  const names = new Set<string>();
  walk(source, (node) => {
    if (ts.isVariableDeclaration(node) || ts.isParameter(node)) {
      bindingNames(node.name, names);
    }
    if (ts.isFunctionDeclaration(node) && node.name !== undefined) {
      names.add(node.name.text);
    }
    if (ts.isImportClause(node) && node.name !== undefined) {
      names.add(node.name.text);
    }
    if (ts.isImportSpecifier(node) || ts.isNamespaceImport(node)) {
      names.add(node.name.text);
    }
  });
  return names;
}

function rootOf(node: ts.Node): ts.Identifier | undefined {
  const pending: ts.Node[] = [node];
  for (const current of pending) {
    if (ts.isIdentifier(current)) return current;
    if (ts.isPropertyAccessExpression(current))
      pending.push(current.expression);
  }
  return undefined;
}

function isBareGlobalCall(
  node: ts.Identifier,
  matches: (chain: string) => boolean
): boolean {
  const parent = node.parent;
  const isBareCall = ts.isCallExpression(parent) && parent.expression === node;
  return isBareCall && !GLOBAL_ROOTS.has(node.text) && matches(node.text);
}

function chainMatch(
  node: ts.Node,
  declared: ReadonlySet<string>,
  matches: (chain: string) => boolean
): boolean {
  if (!ts.isPropertyAccessExpression(node) && !ts.isIdentifier(node))
    return false;
  const root = rootOf(node);
  if (root === undefined || declared.has(root.text)) return false;
  if (ts.isIdentifier(node)) return isBareGlobalCall(node, matches);
  if (ts.isPropertyAccessExpression(node.parent)) return false;
  const chain = globalChain(node);
  return chain !== undefined && matches(chain);
}

function chainMatches(
  source: ts.SourceFile,
  matches: (chain: string) => boolean
): readonly ts.Node[] {
  const declared = declaredNames(source);
  return collect(source, (node) => chainMatch(node, declared, matches));
}

function moduleSpecifiers(source: ts.SourceFile): readonly ts.StringLiteral[] {
  const out: ts.StringLiteral[] = [];
  walk(source, (node) => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      out.push(node.moduleSpecifier);
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const [argument] = node.arguments;
      if (argument !== undefined && ts.isStringLiteral(argument))
        out.push(argument);
    }
  });
  return out;
}

function importsMatching(pattern: RegExp) {
  return (source: ts.SourceFile): readonly ts.Node[] =>
    moduleSpecifiers(source).filter((specifier) =>
      pattern.test(specifier.text)
    );
}

const GESTURE_EVENT =
  /^(pointer(down|move|up|cancel)|touch(start|move|end|cancel)|mouse(down|move|up)|drag(start|end)|wheel|gesture(start|change|end))$/;
const GESTURE_PROP =
  /^on(Pointer(Down|Move|Up|Cancel)|Touch(Start|Move|End|Cancel)|Mouse(Down|Move|Up)|DragStart|Wheel)(Capture)?$/;

function isGlobalReceiver(
  receiver: ts.Expression,
  declared: ReadonlySet<string>
): boolean {
  const root = rootOf(receiver);
  if (root !== undefined && declared.has(root.text)) return false;
  const chain = globalChain(receiver);
  return chain !== undefined && GLOBAL_RECEIVERS.has(chain);
}

function listenerCall(
  node: ts.Node,
  declared: ReadonlySet<string>,
  matchesEvent: (event: string) => boolean,
  anyReceiver: boolean
): boolean {
  if (!ts.isCallExpression(node)) return false;
  if (!ts.isPropertyAccessExpression(node.expression)) return false;
  if (node.expression.name.text !== 'addEventListener') return false;
  if (!anyReceiver && !isGlobalReceiver(node.expression.expression, declared))
    return false;
  const [event] = node.arguments;
  return (
    event !== undefined &&
    ts.isStringLiteralLike(event) &&
    matchesEvent(event.text)
  );
}

function listenerCalls(
  source: ts.SourceFile,
  matchesEvent: (event: string) => boolean,
  anyReceiver: boolean
): readonly ts.Node[] {
  const declared = declaredNames(source);
  return collect(source, (node) =>
    listenerCall(node, declared, matchesEvent, anyReceiver)
  );
}

function gestureRecognizers(source: ts.SourceFile): readonly ts.Node[] {
  const listeners = listenerCalls(
    source,
    (event) => GESTURE_EVENT.test(event),
    true
  );
  const props = collect(
    source,
    (node) =>
      ts.isJsxAttribute(node) && GESTURE_PROP.test(node.name.getText(source))
  );
  return [...listeners, ...props];
}

const UNBOUNDED_COLLECTIONS = new Set(['Map', 'Set']);

function isUnboundedCollection(
  declaration: ts.VariableDeclaration,
  source: ts.SourceFile
): boolean {
  const init = declaration.initializer;
  const annotation = declaration.type?.getText(source) ?? '';
  return (
    init !== undefined &&
    !annotation.startsWith('Readonly') &&
    ts.isNewExpression(init) &&
    (init.arguments?.length ?? 0) === 0 &&
    ts.isIdentifier(init.expression) &&
    UNBOUNDED_COLLECTIONS.has(init.expression.text)
  );
}

function moduleScopeCaches(source: ts.SourceFile): readonly ts.Node[] {
  const out: ts.Node[] = [];
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (isUnboundedCollection(declaration, source)) out.push(declaration);
    }
  }
  return out;
}

const VIEWPORT = new Set([
  'innerWidth',
  'innerHeight',
  'outerWidth',
  'outerHeight',
  'devicePixelRatio',
  'matchMedia',
  'visualViewport',
]);

const SCREEN_METRIC =
  /^screen\.(width|height|availWidth|availHeight|orientation|colorDepth|pixelDepth)/;

function isViewportChain(chain: string): boolean {
  const [head] = chain.split('.');
  return (
    (head !== undefined && VIEWPORT.has(head)) || SCREEN_METRIC.test(chain)
  );
}

const SNIFFING = new Set([
  'navigator.userAgent',
  'navigator.userAgentData',
  'navigator.platform',
  'navigator.vendor',
  'navigator.maxTouchPoints',
  'navigator.standalone',
]);

const HISTORY_CALLS =
  /^history\.(pushState|replaceState|back|forward|go|scrollRestoration)$/;
const LOCATION_CALLS = /^location\.(assign|replace|reload)$/;

function locationAssignments(source: ts.SourceFile): readonly ts.Node[] {
  return collect(source, (node) => {
    if (
      !ts.isBinaryExpression(node) ||
      node.operatorToken.kind !== ts.SyntaxKind.EqualsToken
    ) {
      return false;
    }
    const target = globalChain(node.left);
    return target === 'location' || target === 'location.href';
  });
}

const PLATFORM = ['pkgs/device-client-ts'];
const WEB_ADAPTER_PACKAGE = /-web-client-ts$/;
const GESTURE_PACKAGES = [
  'pkgs/battleship-board-client-ts',
  'pkgs/chess-board-root-client-ts',
  'pkgs/hearts-board-client-ts',
  'pkgs/quoridor-board-client-ts',
  'pkgs/sokoban-board-client-ts',
  'pkgs/ui-devtools-client-ts',
];
const DESIGN_SYSTEM = [...DESIGN_SYSTEM_PACKAGES];
const MEASUREMENT = ['pkgs/observability-root-client-ts'];

const RULES: readonly Rule[] = [
  {
    id: 'platform-sdk-import',
    message: 'imports a native platform SDK',
    instead:
      'a typed port in @pkgs/device-shared-ts implemented once in @pkgs/device-client-ts',
    owners: PLATFORM,
    find: importsMatching(
      /^@(capacitor|capacitor-community|ionic|tauri-apps)\/|^cordova/
    ),
  },
  {
    id: 'router-import',
    message: 'imports the router directly',
    instead:
      'the AppRouter facade from @pkgs/ui-root-client-ts/app-router (`useRouter`, `usePathname`, `useLocalSearchParams`)',
    owners: [...DESIGN_SYSTEM, 'libs/app-root-client-ts'],
    find: importsMatching(/^@solidjs\/router$/),
  },
  {
    id: 'viewport-read',
    message: 'reads viewport or display metrics',
    instead:
      'a design-system layout primitive (Screen, Stack*, board fit) that already tracks the viewport, safe areas and keyboard',
    owners: [...DESIGN_SYSTEM, ...PLATFORM, ...MEASUREMENT],
    adapters: true,
    find: (source) => chainMatches(source, isViewportChain),
  },
  {
    id: 'platform-sniffing',
    message: 'sniffs the platform',
    instead:
      'a capability on a port in @pkgs/device-shared-ts, never a platform name',
    owners: [...PLATFORM, ...MEASUREMENT],
    find: (source) => chainMatches(source, (chain) => SNIFFING.has(chain)),
  },
  {
    id: 'direct-haptics',
    message: 'vibrates the device directly',
    instead:
      'the HapticsPort (`useHaptics`) through a design-system primitive; its policy decides when a haptic is appropriate',
    owners: PLATFORM,
    find: (source) =>
      chainMatches(source, (chain) => chain === 'navigator.vibrate'),
  },
  {
    id: 'history-manipulation',
    message: 'manipulates browser history or location',
    instead:
      'the AppRouter facade (`useRouter().push / replace / back`) so deep links, back gestures and tab histories stay consistent',
    owners: [...DESIGN_SYSTEM, ...PLATFORM],
    adapters: true,
    find: (source) => [
      ...chainMatches(
        source,
        (chain) => HISTORY_CALLS.test(chain) || LOCATION_CALLS.test(chain)
      ),
      ...locationAssignments(source),
    ],
  },
  {
    id: 'gesture-recognizer',
    message: 'recognizes pointer, touch or wheel gestures itself',
    instead:
      'a design-system primitive (Pressable, Button, ScrollView, sheet, swipe row); a new gesture is a new primitive in @pkgs/ui-root-client-ts',
    owners: [...DESIGN_SYSTEM, ...GESTURE_PACKAGES],
    find: gestureRecognizers,
  },
  {
    id: 'global-listener',
    message: 'attaches an unmanaged global event listener',
    instead:
      'an injected port that owns its listener and cleanup (app lifecycle, network state, keyboard shortcuts, layout mode)',
    owners: [...DESIGN_SYSTEM, ...PLATFORM, ...MEASUREMENT],
    adapters: true,
    find: (source) => listenerCalls(source, () => true, false),
  },
  {
    id: 'frame-loop',
    message: 'schedules its own animation frames',
    instead:
      'the injected frame scheduler (`Frames`) or a design-system motion primitive',
    owners: [
      ...DESIGN_SYSTEM,
      ...PLATFORM,
      ...MEASUREMENT,
      'pkgs/clock-client-ts',
    ],
    find: (source) =>
      chainMatches(source, (chain) =>
        /^(requestAnimationFrame|cancelAnimationFrame|requestIdleCallback|cancelIdleCallback)$/.test(
          chain
        )
      ),
  },
  {
    id: 'module-scope-cache',
    message: 'keeps a module-scope Map or Set that nothing bounds',
    instead:
      'a bounded cache (createBoundedCache from @pkgs/ui-root-shared-ts/bounded-cache) or state owned by a component, port or WeakMap',
    owners: [],
    find: moduleScopeCaches,
  },
];

export const PLATFORM_RULE_IDS: readonly string[] = RULES.map(
  (rule) => rule.id
);

export type PlatformException = {
  readonly rule: string;
  readonly path: string;
  readonly reason: string;
};

function isOwned(rule: Rule, pkgDir: string, path: string): boolean {
  const inOwner = rule.owners.some(
    (owner) => pkgDir === owner || path.startsWith(`${owner}/`)
  );
  return (
    inOwner || (rule.adapters === true && WEB_ADAPTER_PACKAGE.test(pkgDir))
  );
}

function ruleViolations(
  rule: Rule,
  site: { readonly source: ts.SourceFile; readonly path: string },
  args: {
    readonly exceptions: readonly PlatformException[];
    readonly used: Set<PlatformException>;
  }
): string[] {
  const { source, path } = site;
  const { used } = args;
  const found = rule.find(source);
  if (found.length === 0) return [];
  const exception = args.exceptions.find(
    (candidate) => candidate.rule === rule.id && candidate.path === path
  );
  if (exception !== undefined) {
    used.add(exception);
    return [];
  }
  return found.map(
    (node) =>
      `${path}:${lineOf(source, node)}: [${rule.id}] ${rule.message} — use ${rule.instead}`
  );
}

function fileViolations(
  file: PlatformSource,
  args: {
    readonly pkgDir: string;
    readonly exceptions: readonly PlatformException[];
  },
  used: Set<PlatformException>
): string[] {
  const path = `${args.pkgDir}/${file.path}`;
  const source = ts.createSourceFile(
    file.path,
    file.text,
    ts.ScriptTarget.Latest,
    true,
    /\.tsx$/.test(file.path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const out: string[] = [];
  for (const rule of RULES) {
    if (isOwned(rule, args.pkgDir, path)) continue;
    out.push(
      ...ruleViolations(
        rule,
        { source, path },
        { exceptions: args.exceptions, used }
      )
    );
  }
  return out;
}

export function platformBoundaryViolations(args: {
  readonly pkgDir: string;
  readonly files: readonly PlatformSource[];
  readonly exceptions: readonly PlatformException[];
}): readonly string[] {
  const used = new Set<PlatformException>();
  const out: string[] = [];
  for (const file of args.files) out.push(...fileViolations(file, args, used));
  for (const exception of args.exceptions) {
    if (!exception.path.startsWith(`${args.pkgDir}/`)) continue;
    if (used.has(exception)) continue;
    out.push(
      `${exception.path}: [${exception.rule}] stale exception — the violation is gone, delete the entry from libs/tools-harness-ts/scripts/platform-exceptions.ts`
    );
  }
  return out;
}

const GOVERNED_PACKAGE = /^(apps|libs|pkgs)\/[^/]+-client-ts$/;
const NON_PRODUCT_FILE = /(^|\/)tests\/|\.checks\.tsx?$|\.d\.ts$/;

export function isPlatformGoverned(pkgDir: string): boolean {
  return GOVERNED_PACKAGE.test(pkgDir);
}

export function platformSources(
  files: readonly PlatformSource[]
): readonly PlatformSource[] {
  return files.filter(
    (file) =>
      /^src\//.test(file.path) &&
      isProductionSource(file.path) &&
      !NON_PRODUCT_FILE.test(file.path)
  );
}
