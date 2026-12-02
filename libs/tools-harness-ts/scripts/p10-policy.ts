import type { P10RuleId } from './p10-rules';

export const P10_BURN_DOWN_RULES: readonly P10RuleId[] = [
  'P10-1-COMPLEXITY',
  'P10-1-NESTING',
  'P10-1-RECURSION',
  'P10-2-UNBOUNDED-LOOP',
  'P10-4-FUNCTION-LINES',
  'P10-6-MODULE-MUTABLE',
  'P10-7-EMPTY-CATCH',
  'P10-7-NON-NULL',
  'P10-7-TYPE-ASSERTION',
];

export type P10Exception = {
  readonly rule: P10RuleId;
  readonly path: string;
  readonly count: number;
  readonly reason: string;
};

const DOM_STUB =
  'a DOM test replaces one host method on the shared prototype for its duration and restores it; the DOM has no per-instance seam';

function exception(
  rule: P10RuleId,
  path: string,
  count: number,
  reason: string
): P10Exception {
  return { rule, path, count, reason };
}

export const P10_EXCEPTIONS: readonly P10Exception[] = [
  exception(
    'P10-8-PROTOTYPE-MUTATION',
    'pkgs/dev-owner-server-ts/src/dev-owner-hook.cjs',
    1,
    'the owned-command gate wraps the one Node method that spawns a child process, so no spawned process escapes ownership'
  ),
  exception(
    'P10-1-DYNAMIC-CODE',
    'pkgs/dev-owner-server-ts/tests/dev-owner-worker-fixture.cjs',
    1,
    'the fixture worker loads the hook under test from the path its parent passes in workerData'
  ),
  exception(
    'P10-7-ANY',
    'pkgs/sql-client-postgres-shared-ts/src/pg-types.ts',
    2,
    'mirrors the overloaded node-postgres query signatures, which the isomorphic package cannot import and no single signature expresses'
  ),
  exception(
    'P10-8-PROTOTYPE-MUTATION',
    'libs/game-puzzle-client-ts/tests/puzzle-move-strip-scroll.test.tsx',
    2,
    DOM_STUB
  ),
  exception(
    'P10-8-PROTOTYPE-MUTATION',
    'pkgs/chess-board-root-client-ts/tests/promotion-reveal.test.tsx',
    2,
    DOM_STUB
  ),
  exception(
    'P10-8-PROTOTYPE-MUTATION',
    'pkgs/game-ui-client-ts/tests/chess-viewport-stage.test.tsx',
    2,
    DOM_STUB
  ),
  exception(
    'P10-8-PROTOTYPE-MUTATION',
    'pkgs/game-ui-client-ts/tests/game-board-stage-actions-fit.test.tsx',
    4,
    DOM_STUB
  ),
  exception(
    'P10-8-PROTOTYPE-MUTATION',
    'pkgs/ui-root-client-ts/tests/interaction-primitives.test.tsx',
    6,
    DOM_STUB
  ),
  exception(
    'P10-8-PROTOTYPE-MUTATION',
    'pkgs/ui-root-harness-ts/tests/surface-exit.test.tsx',
    2,
    DOM_STUB
  ),
  exception(
    'P10-8-PROTOTYPE-MUTATION',
    'pkgs/vite-workspace-resolver-server-ts/tests/lingui-macro.test.ts',
    1,
    'the regression reproduces a pre-ES2015 constructor whose prototype is an Error instance'
  ),
  exception(
    'P10-8-PROTOTYPE-MUTATION',
    'pkgs/ui-testing-bun-webview-server-ts/src/browser-process-channel.ts',
    1,
    'revives an error serialized across the browser process boundary as its original class without running that class constructor'
  ),
  exception(
    'P10-1-DYNAMIC-CODE',
    'pkgs/sync-engine-harness-ts/src/scenario-dispose-hook.ts',
    1,
    'bun:test exists only under the test runner and a static import would break the browser harness bundle, so the dispose hook loads it when a kit registers'
  ),
  exception(
    'P10-8-PROTOTYPE-MUTATION',
    'libs/light-cycles-harness-ts/src/light-cycles-resource-probes.ts',
    1,
    'the resource probe counts live tick subscriptions by wrapping the one method that creates them'
  ),
];

export const P10_DEBT_FILE = 'p10-debt.json';

export type LintSuppression = {
  readonly path: string;
  readonly rule: string;
  readonly reason: string;
};

const NATIVE_ROLE =
  'a native-feeling control that the design system renders as a non-interactive element with a keyboard handler attached to its host';

export const LINT_SUPPRESSIONS: readonly LintSuppression[] = [
  {
    path: 'pkgs/game-board-ui-client-ts/src/trail-arena-input.tsx',
    rule: 'jsx-a11y/no-noninteractive-element-interactions',
    reason: NATIVE_ROLE,
  },
  {
    path: 'pkgs/game-board-ui-client-ts/src/trail-arena-input.tsx',
    rule: 'jsx-a11y/no-noninteractive-tabindex',
    reason: NATIVE_ROLE,
  },
  {
    path: 'pkgs/game-board-ui-client-ts/src/direction-pad/index.tsx',
    rule: 'solid/reactivity',
    reason: 'the handler reads the prop at event time, not at setup',
  },
  {
    path: 'pkgs/game-board-ui-client-ts/src/tile-board/index.tsx',
    rule: 'jsx-a11y/no-noninteractive-element-interactions',
    reason: NATIVE_ROLE,
  },
  {
    path: 'pkgs/game-board-ui-client-ts/src/tile-board/index.tsx',
    rule: 'jsx-a11y/no-noninteractive-tabindex',
    reason: NATIVE_ROLE,
  },
  {
    path: 'pkgs/ui-root-client-ts/src/arrow-key-group/index.tsx',
    rule: 'jsx-a11y/no-noninteractive-element-interactions',
    reason: NATIVE_ROLE,
  },
  {
    path: 'pkgs/ui-root-client-ts/src/arrow-key-group/index.tsx',
    rule: 'jsx-a11y/no-noninteractive-tabindex',
    reason: NATIVE_ROLE,
  },
  {
    path: 'pkgs/chess-board-root-client-ts/src/chess-board-view/index.tsx',
    rule: 'jsx-a11y/no-noninteractive-element-interactions',
    reason: NATIVE_ROLE,
  },
  {
    path: 'pkgs/chess-board-root-client-ts/src/chess-board-view/index.tsx',
    rule: 'jsx-a11y/no-noninteractive-tabindex',
    reason: NATIVE_ROLE,
  },
  {
    path: 'pkgs/feedback-client-ts/src/wall-browser.ts',
    rule: 'typescript/no-deprecated',
    reason: 'reads the one browser API the feedback wall still needs',
  },
  {
    path: 'pkgs/chess-board-root-harness-ts/src/entry.tsx',
    rule: 'typescript/consistent-type-definitions',
    reason: 'module augmentation requires an interface',
  },
];

export function isRegisteredLintSuppression(
  path: string,
  comment: string
): boolean {
  const rule = /^\/\/ oxlint-disable-next-line (\S+)$/.exec(comment)?.[1];
  return LINT_SUPPRESSIONS.some(
    (entry) => entry.path === path && entry.rule === rule
  );
}
