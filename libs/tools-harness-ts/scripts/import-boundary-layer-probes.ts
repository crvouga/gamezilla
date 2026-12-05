export type Probe = {
  readonly path: string;
  readonly source: string;
  readonly message: string | null;
};

export const LAYER_PROBES: readonly Probe[] = [
  {
    path: 'libs/game-session-shared-ts/src/concrete.ts',
    source: "import { rules } from '@libs/chess-rules-shared-ts/chess-rules';",
    message:
      'Shared game components receive rules and presentation through ports',
  },
  {
    path: 'libs/game-session-client-ts/src/concrete.ts',
    source: "export { Board } from '@libs/connect-four-client-ts/board';",
    message:
      'Shared game components receive rules and presentation through ports',
  },
  {
    path: 'libs/game-session-shared-ts/src/hearts.ts',
    source: "import { rules } from '@libs/hearts-shared-ts/rules';",
    message:
      'Shared game components receive rules and presentation through ports',
  },
  {
    path: 'libs/spaces-client-ts/src/sokoban.ts',
    source: "import { Board } from '@pkgs/sokoban-board-client-ts/board';",
    message:
      'Shared game components receive rules and presentation through ports',
  },
  {
    path: 'libs/game-matchmaking-shared-ts/src/concrete.ts',
    source: "const game = import('chess.js');",
    message:
      'Shared game components receive rules and presentation through ports',
  },
  {
    path: 'pkgs/turn-game-client-ts/src/concrete.ts',
    source: "const rules = require('@libs/game-catalog-shared-ts/turn-games');",
    message:
      'Shared game components receive rules and presentation through ports',
  },
  {
    path: 'libs/synthetic-population-shared-ts/src/concrete.ts',
    source: "import { Chess } from 'chess.js';",
    message:
      'Shared game components receive rules and presentation through ports',
  },
  {
    path: 'libs/game-session-harness-ts/src/concrete.ts',
    source:
      "import { probe } from '@libs/chess-root-harness-ts/chess-game-session-board';",
    message:
      'Shared game components receive rules and presentation through ports',
  },
  {
    path: 'libs/game-matchmaking-harness-ts/src/concrete.ts',
    source:
      "import { TURN_GAMES } from '@libs/game-catalog-shared-ts/turn-games';",
    message:
      'Shared game components receive rules and presentation through ports',
  },
  {
    path: 'libs/synthetic-population-shared-ts/src/port.ts',
    source:
      "import type { GameAutomation } from '@pkgs/turn-game-shared-ts/game-automation';",
    message: null,
  },
  {
    path: 'libs/game-session-client-ts/src/port.ts',
    source:
      "import { useGamePresentation } from '@pkgs/turn-game-client-ts/turn-games-context';",
    message: null,
  },
  {
    path: 'libs/chess-root-harness-ts/tests/concrete.test.ts',
    source: "import { rules } from '@libs/chess-rules-shared-ts/chess-rules';",
    message: null,
  },
  {
    path: 'libs/zz/src/verify-token.ts',
    source:
      "const url = 'https://api.cloudflare.com/client/v4/user/tokens/verify';",
    message: null,
  },
  {
    path: 'libs/zz/src/observability-raw.ts',
    source: "span.setAttribute('app.mutation.id', id);",
    message: 'raw observability attribute strings',
  },
  {
    path: 'libs/zz/src/observability-attr.ts',
    source: 'span.setAttribute(ATTR.APP_MUTATION_ID, id);',
    message: null,
  },
  {
    path: 'libs/zz/src/stamp-user.ts',
    source: 'span.setAttribute(ATTR.USER_ID, id);',
    message: 'Bind identity with bindIdentity()',
  },
  {
    path: 'libs/zz/src/stamp-device.ts',
    source: 'activeSpan()?.setAttribute(ATTR.APP_DEVICE_ID, id);',
    message: 'Bind identity with bindIdentity()',
  },
  {
    path: 'libs/zz/src/bind-user.ts',
    source: 'bindIdentity({ userId: id });',
    message: null,
  },
  {
    path: 'apps/zz/src/console.ts',
    source: "console.log('temporary debug');",
    message: 'structured observability instead of console.log',
  },
  {
    path: 'apps/zz/src/console-error.ts',
    source: "console.error('terminal error surface');",
    message: null,
  },
  {
    path: 'pkgs/observability-root-shared-ts/src/sdk.ts',
    source:
      "import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';",
    message: 'core and query are runtime-agnostic',
  },
  {
    path: 'pkgs/observability-root-shared-ts/src/api.ts',
    source: "import { trace } from '@opentelemetry/api';",
    message: null,
  },
  {
    path: 'libs/app-root-server-ts/src/request-telemetry.ts',
    source:
      "import { withSpan } from '@pkgs/observability-root-shared-ts/span';",
    message: null,
  },
  {
    path: 'libs/zz-client-ts/src/observability-feature.ts',
    source:
      "import { withSpan } from '@pkgs/observability-root-shared-ts/span';",
    message: 'confined to the ADR boundary-file inventory',
  },
  {
    path: 'libs/zz-client-ts/src/reproducible-error.ts',
    source:
      "import { ReproducibleError } from '@pkgs/observability-root-shared-ts/reproducible-error';",
    message: null,
  },
  {
    path: 'libs/game-simulation-shared-ts/src/simulation-failure.ts',
    source:
      "import { recordException } from '@pkgs/observability-root-shared-ts/span';",
    message: 'confined to the ADR boundary-file inventory',
  },
  {
    path: 'apps/product-client-ts/src/main.tsx',
    source:
      "import { createNodeTelemetry } from '@pkgs/observability-root-server-ts/node-node';",
    message: 'Node observability runtime is restricted',
  },
  {
    path: 'apps/product-api-ts/src/room.ts',
    source:
      "import { createBrowserTelemetry } from '@pkgs/observability-root-client-ts/browser';",
    message: 'browser observability runtime is restricted',
  },
  {
    path: 'libs/app-root-client-ts/src/browser-boundaries.ts',
    source:
      "import { createWorkerTelemetry } from '@pkgs/observability-root-server-ts/worker-worker';",
    message: 'Worker observability runtime is restricted',
  },
  {
    path: 'libs/zz/src/bad-span.ts',
    source: "startSpan('request');",
    message: 'Span names must match domain.action',
  },
  {
    path: 'libs/zz/src/good-span.ts',
    source: "startSpan('request.handle');",
    message: null,
  },
  {
    path: 'libs/zz/src/using-io.ts',
    source:
      "async function run() { using span = startSpan('request.handle'); await http.fetch('/api'); }",
    message: 'using startSpan scope',
  },
  {
    path: 'libs/zz/src/with-span-io.ts',
    source:
      "async function run() { await withSpan('request.handle', () => http.fetch('/api')); }",
    message: null,
  },
  {
    path: 'pkgs/equal-shared-ts/src/view.ts',
    source: "import { createSignal } from 'solid-js';",
    message: 'Framework-agnostic core must not import solid-js',
  },
  {
    path: 'pkgs/equal-client/src/solid.ts',
    source: "import { createSignal } from 'solid-js';",
    message: null,
  },
  {
    path: 'pkgs/equal-shared-ts/src/plain.ts',
    source: "import { x } from './x';",
    message: null,
  },
  {
    path: 'libs/zz/src/prod.ts',
    source: "import { h } from '../tests/helper';",
    message: 'Production code must not import test code',
  },
  {
    path: 'libs/zz/src/uses-fixtures.ts',
    source: "import { s } from './fixture-tests/run';",
    message: null,
  },
  {
    path: 'pkgs/zz-shared-ts/src/leaf.ts',
    source: "import { a } from '@libs/auth-shared-ts/x';",
    message: 'pkgs/ must not import libs/ or apps/',
  },
  {
    path: 'pkgs/zz/src/relative.ts',
    source: "import { a } from '../../../libs/auth/src/x';",
    message: 'pkgs/ must not import libs/ or apps/',
  },
  {
    path: 'libs/zz/src/app.ts',
    source: "import { a } from '@apps/product-client-ts/x';",
    message: 'libs/ must not import apps/',
  },
  {
    path: 'libs/zz-shared-ts/src/net.ts',
    source: "import { a } from '@pkgs/http-client-shared-ts/http-client';",
    message: 'Shared game/domain logic must not import networking',
  },
  {
    path: 'libs/zz-shared-ts/src/transport.ts',
    source:
      "export { createWebSocketPubSub } from '@pkgs/pubsub-websocket-shared-ts/create-websocket-pubsub';",
    message: 'Shared game/domain logic must not import networking',
  },
  {
    path: 'libs/zz-client-ts/src/harness-user.ts',
    source:
      "import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';",
    message: '@pkgs/harness-root-shared-ts is harness-only',
  },
  {
    path: 'libs/zz-client-ts/src/report-user.ts',
    source: "import { r } from '@pkgs/harness-console-client-ts/app';",
    message: null,
  },
  {
    path: 'pkgs/harness-root-shared-ts/src/core.ts',
    source: "import fc from 'fast-check';",
    message:
      '@pkgs/harness-root-shared-ts core (except src/fast-check/ and tests)',
  },
  {
    path: 'libs/zz-server-ts/src/route.ts',
    source:
      "import { PaddleMembershipBilling } from '@pkgs/billing-paddle-shared-ts/paddle-membership';",
    message:
      'Product code knows billing only through the @pkgs/billing-root-shared-ts',
  },
];
