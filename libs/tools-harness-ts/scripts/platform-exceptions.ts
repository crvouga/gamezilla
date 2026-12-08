import type { PlatformException } from './platform-boundaries';

const COMPOSITION_ENTRY = 'composition entry that owns its browser lifecycle';
const WALL_ADAPTER =
  'wall adapter that is the only place its browser capability is read';

export const PLATFORM_EXCEPTIONS: readonly PlatformException[] = [
  {
    rule: 'direct-sound-playback',
    path: 'libs/app-root-client-ts/src/wall-client-env.ts',
    reason: WALL_ADAPTER,
  },
  {
    rule: 'direct-sound-playback',
    path: 'libs/app-root-client-ts/src/in-memory-client-ports.ts',
    reason: WALL_ADAPTER,
  },
  {
    rule: 'direct-sound-playback',
    path: 'libs/app-root-client-ts/src/test-device-ports.ts',
    reason: WALL_ADAPTER,
  },
  {
    rule: 'global-listener',
    path: 'libs/observatory-client-ts/src/live-session-reporter.tsx',
    reason: 'ends the live session when the page is discarded',
  },
  {
    rule: 'global-listener',
    path: 'apps/product-client-ts/src/main.tsx',
    reason: COMPOSITION_ENTRY,
  },
  {
    rule: 'history-manipulation',
    path: 'apps/product-client-ts/src/root.ts',
    reason: 'startup stall recovery reloads the document before the app exists',
  },
  {
    rule: 'global-listener',
    path: 'libs/app-env-client-ts/src/browser-boundaries.ts',
    reason:
      'installs the one set of interaction and error boundary listeners for observability',
  },
  {
    rule: 'module-scope-cache',
    path: 'libs/app-env-client-ts/src/browser-identity.ts',
    reason: 'keyed by the four startup stages, so it cannot grow',
  },
  {
    rule: 'global-listener',
    path: 'libs/app-root-client-ts/src/start-browser-observability.ts',
    reason: COMPOSITION_ENTRY,
  },
  {
    rule: 'history-manipulation',
    path: 'libs/app-root-client-ts/src/wall-client-env.ts',
    reason: WALL_ADAPTER,
  },
  {
    rule: 'frame-loop',
    path: 'libs/app-root-client-ts/src/wall-client-env.ts',
    reason: WALL_ADAPTER,
  },
  {
    rule: 'history-manipulation',
    path: 'libs/app-root-client-ts/src/wall-open-auth-session.ts',
    reason: 'redirecting to the identity provider leaves the app by design',
  },
  {
    rule: 'module-scope-cache',
    path: 'libs/spaces-client-ts/src/space-quiet-registry.ts',
    reason:
      'registrations are removed by the disposer returned from registerSpaceQuiet',
  },
  {
    rule: 'history-manipulation',
    path: 'pkgs/assert-crash-browser-client-ts/src/crash-handler-browser.ts',
    reason: 'crash overlay offers a document reload when the app cannot run',
  },
  {
    rule: 'viewport-read',
    path: 'pkgs/chess-board-root-client-ts/src/board-motion-context.ts',
    reason: 'wall environment for board animation: reduced motion',
  },
  {
    rule: 'global-listener',
    path: 'pkgs/chess-board-root-client-ts/src/board-motion-context.ts',
    reason: 'wall environment for board animation: page visibility',
  },
];
