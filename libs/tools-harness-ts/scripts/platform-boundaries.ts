import ts from 'typescript';
import { DESIGN_SYSTEM_PACKAGES } from './design-vocabulary';
import {
  chainMatches,
  collect,
  declaredNames,
  GLOBAL_RECEIVERS,
  globalChain,
  importsMatching,
  lineOf,
  rootOf,
} from './platform-syntax';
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

const SOUND_PACKAGE = /^@pkgs\/sounds-(client|shared)-ts\//;
const SOUND_PLAYBACK_MODULE =
  /^@pkgs\/sounds-shared-ts\/(sound-id|sound-urls|sound-volumes|sound-engine|chess-sound-urls|web-audio-[a-z-]+|[a-z-]*audio-playback-port|play-from-start|safe-audio-play)$/;
const SOUND_PLAYBACK_NAMES: ReadonlySet<string> = new Set([
  'useSoundEngine',
  'useOptionalSoundEngine',
  'useSound',
  'createAudioPlayer',
  'createAudioPlayerStatus',
  'createPlayFromStartHandles',
  'useAudioPlaybackPort',
  'warmAudioPlayers',
  'SoundEngineProvider',
  'AudioPlaybackProvider',
  'useSoundsPreference',
  'useOptionalSoundsPreference',
  'SoundsPreferenceProvider',
  'useOptionalAudioPlaybackPort',
]);

function importsSoundPlayback(declaration: ts.ImportDeclaration): boolean {
  const from = ts.isStringLiteral(declaration.moduleSpecifier)
    ? declaration.moduleSpecifier.text
    : '';
  const clause = declaration.importClause;
  if (!SOUND_PACKAGE.test(from) || clause === undefined || clause.isTypeOnly)
    return false;
  if (SOUND_PLAYBACK_MODULE.test(from)) return true;
  const named = clause.namedBindings;
  if (named === undefined || !ts.isNamedImports(named)) return false;
  return named.elements.some(
    (element) =>
      !element.isTypeOnly &&
      SOUND_PLAYBACK_NAMES.has((element.propertyName ?? element.name).text)
  );
}

function soundPlaybackImports(source: ts.SourceFile): readonly ts.Node[] {
  return collect(
    source,
    (node) => ts.isImportDeclaration(node) && importsSoundPlayback(node)
  );
}

const GESTURE_EVENT =
  /^(pointer(down|move|up|cancel)|touch(start|move|end|cancel)|mouse(down|move|up)|drag(start|end)|wheel|gesture(start|change|end))$/;
const GESTURE_PROP =
  /^on(Pointer(Down|Move|Up|Cancel)|Touch(Start|Move|End|Cancel)|Mouse(Down|Move|Up)|DragStart|Wheel)(Capture)?$/;

function addEventListenerCall(
  node: ts.Node
):
  | { readonly call: ts.CallExpression; readonly receiver: ts.Expression }
  | undefined {
  if (
    !ts.isCallExpression(node) ||
    !ts.isPropertyAccessExpression(node.expression)
  )
    return undefined;
  if (node.expression.name.text !== 'addEventListener') return undefined;
  return { call: node, receiver: node.expression.expression };
}

function isGlobalReceiver(
  receiver: ts.Expression,
  declared: ReadonlySet<string>
): boolean {
  const root = rootOf(receiver);
  if (root !== undefined && declared.has(root.text)) return false;
  const chain = globalChain(receiver);
  return chain !== undefined && GLOBAL_RECEIVERS.has(chain);
}

function isMatchingListener(
  node: ts.Node,
  declared: ReadonlySet<string>,
  matchesEvent: (event: string) => boolean,
  anyReceiver: boolean
): boolean {
  const listener = addEventListenerCall(node);
  if (listener === undefined) return false;
  if (!anyReceiver && !isGlobalReceiver(listener.receiver, declared)) {
    return false;
  }
  const [event] = listener.call.arguments;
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
    isMatchingListener(node, declared, matchesEvent, anyReceiver)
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

function isEmptyCollection(init: ts.Expression): boolean {
  return (
    ts.isNewExpression(init) &&
    (init.arguments?.length ?? 0) === 0 &&
    ts.isIdentifier(init.expression) &&
    UNBOUNDED_COLLECTIONS.has(init.expression.text)
  );
}

function isUnboundedCollection(
  declaration: ts.VariableDeclaration,
  source: ts.SourceFile
): boolean {
  const init = declaration.initializer;
  const annotation = declaration.type?.getText(source) ?? '';
  return (
    init !== undefined &&
    !annotation.startsWith('Readonly') &&
    isEmptyCollection(init)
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
const ANIMATION_LIBRARY_IMPORT =
  /^(framer-motion|motion|gsap|animejs|@formkit\/auto-animate|solid-transition-group|vaul)(\/|$)/;

function directViewTransitionCalls(source: ts.SourceFile): readonly ts.Node[] {
  return collect(
    source,
    (node) =>
      ts.isPropertyAccessExpression(node) &&
      node.name.text === 'startViewTransition'
  );
}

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

const PLATFORM = ['pkgs/device-client-ts', 'pkgs/device-capacitor-client-ts'];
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
const SOUND_OWNERS = [
  'pkgs/sounds-client-ts',
  'pkgs/design-system-client-ts',
  'pkgs/game-sensory-client-ts',
  'pkgs/chess-board-root-client-ts',
  'pkgs/tts-root-client-ts',
];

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
    id: 'direct-clipboard',
    message: 'reads or writes the system clipboard directly',
    instead:
      'the ClipboardPort (`env.clipboard` or `useClipboard` from `@pkgs/device-client-ts/solid`) so multi-actor and headless tests stay isolated',
    owners: [
      ...PLATFORM,
      'pkgs/assert-crash-browser-client-ts',
      'pkgs/feedback-client-ts',
      'pkgs/harness-console-client-ts',
    ],
    adapters: true,
    find: (source) =>
      chainMatches(
        source,
        (chain) =>
          chain === 'navigator.clipboard' ||
          chain.startsWith('navigator.clipboard.')
      ),
  },
  {
    id: 'direct-geolocation',
    message: 'reads device geolocation directly',
    instead:
      'the GeolocationPort (`env.geolocation`) on `ClientEnv` so location access is injected at the composition root',
    owners: [...PLATFORM, 'libs/app-root-client-ts'],
    adapters: true,
    find: (source) =>
      chainMatches(
        source,
        (chain) =>
          chain === 'navigator.geolocation' ||
          chain.startsWith('navigator.geolocation.')
      ),
  },
  {
    id: 'direct-sound-playback',
    message: 'plays or names a sound itself',
    instead:
      'a cue: a design-system component or `useUiCue` for what a person did, the game `cues` declaration for what a board made happen, or `@pkgs/design-system-client-ts/sound-controls` for sound preferences; the theme in the composition root decides the sound',
    owners: SOUND_OWNERS,
    find: soundPlaybackImports,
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
    id: 'direct-view-transition',
    message: 'calls startViewTransition directly',
    instead: 'a direct navigation or shell update',
    owners: [],
    find: directViewTransitionCalls,
  },
  {
    id: 'animation-library-import',
    message: 'imports a third-party animation library',
    instead: 'the CSS motion primitives in @pkgs/ui-root-client-ts',
    owners: [],
    find: importsMatching(ANIMATION_LIBRARY_IMPORT),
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

type RuleCheck = {
  readonly pkgDir: string;
  readonly path: string;
  readonly source: ts.SourceFile;
  readonly exceptions: readonly PlatformException[];
  readonly used: Set<PlatformException>;
};

function isOwnedByRule(rule: Rule, pkgDir: string, path: string): boolean {
  const inOwner = rule.owners.some(
    (owner) => pkgDir === owner || path.startsWith(`${owner}/`)
  );
  return (
    inOwner || (rule.adapters === true && WEB_ADAPTER_PACKAGE.test(pkgDir))
  );
}

function ruleViolations(rule: Rule, check: RuleCheck): readonly string[] {
  if (isOwnedByRule(rule, check.pkgDir, check.path)) return [];
  const found = rule.find(check.source);
  if (found.length === 0) return [];
  const exception = check.exceptions.find(
    (candidate) => candidate.rule === rule.id && candidate.path === check.path
  );
  if (exception !== undefined) {
    check.used.add(exception);
    return [];
  }
  return found.map(
    (node) =>
      `${check.path}:${lineOf(check.source, node)}: [${rule.id}] ${rule.message} — use ${rule.instead}`
  );
}

function staleExceptions(
  pkgDir: string,
  exceptions: readonly PlatformException[],
  used: ReadonlySet<PlatformException>
): readonly string[] {
  return exceptions
    .filter(
      (exception) =>
        exception.path.startsWith(`${pkgDir}/`) && !used.has(exception)
    )
    .map(
      (exception) =>
        `${exception.path}: [${exception.rule}] stale exception — the violation is gone, delete the entry from libs/tools-harness-ts/scripts/platform-exceptions.ts`
    );
}

export function platformBoundaryViolations(args: {
  readonly pkgDir: string;
  readonly files: readonly PlatformSource[];
  readonly exceptions: readonly PlatformException[];
}): readonly string[] {
  const out: string[] = [];
  const used = new Set<PlatformException>();
  for (const file of args.files) {
    const path = `${args.pkgDir}/${file.path}`;
    const source = ts.createSourceFile(
      file.path,
      file.text,
      ts.ScriptTarget.Latest,
      true,
      /\.tsx$/.test(file.path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    );
    const check: RuleCheck = {
      pkgDir: args.pkgDir,
      path,
      source,
      exceptions: args.exceptions,
      used,
    };
    for (const rule of RULES) out.push(...ruleViolations(rule, check));
  }
  out.push(...staleExceptions(args.pkgDir, args.exceptions, used));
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
