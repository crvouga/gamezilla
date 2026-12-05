import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  DATA_TRANSPORT_CATEGORIES,
  DATA_TRANSPORT_REGISTRY,
  type DataSource,
  type DataTransportOwner,
  dataBoundaryViolations,
  dataSources,
  dataUses,
  isDataGoverned,
} from './data-boundaries';
import {
  DATA_TRANSPORT_OWNERS,
  DATA_TRANSPORT_PACKAGES,
} from './data-transport-owners';

const ROOT = join(import.meta.dir, '..', '..', '..');
const SCRATCH = join(ROOT, '.cache', 'data-boundaries-scratch');
const PKG = 'libs/example-client-ts';

function rulesOf(text: string, path = 'src/feature.tsx'): string[] {
  return dataUses({ path, text }).map((use) => use.rule);
}

function violationsFor(
  files: readonly DataSource[],
  owners: readonly DataTransportOwner[] = []
): readonly string[] {
  return dataBoundaryViolations({
    pkgDir: PKG,
    files,
    owners,
    transportPackages: [],
  });
}

const FETCHING = "export const load = () => fetch('/somewhere');";

describe('a network call is recognized however it is spelled', () => {
  test.each([
    ['fetch("/x")', ['fetch']],
    ['await http.fetch(url)', ['fetch']],
    ['await fetchFn(url)', ['fetch']],
    ['const f = globalThis.fetch;', ['fetch']],
    ['type Fetch = typeof fetch;', ['fetch']],
    ['const load = options.fetch;', ['fetch']],
  ])('%s', (text, rules) => {
    expect(rulesOf(text)).toEqual(rules);
  });

  test.each([
    ['new WebSocket(url)', ['socket']],
    ['new XMLHttpRequest()', ['socket']],
    ['new EventSource(url)', ['socket']],
    ['navigator.sendBeacon(url, body)', ['socket']],
    [
      "import { WebSocketRoomTransport } from '@pkgs/room-adapter-web-shared-ts/websocket-transport';",
      ['socket'],
    ],
    [
      "import { createWebSocketPubSub } from '@pkgs/pubsub-websocket-shared-ts/create-websocket-pubsub';",
      ['socket'],
    ],
  ])('%s', (text, rules) => {
    expect(rulesOf(text)).toEqual(rules);
  });

  test('building an /api URL is a request in the making', () => {
    expect(rulesOf("const url = '/api/things';")).toEqual(['api-url']);
    expect(rulesOf('const url = `${base}/api${path}`;')).toEqual(['api-url']);
    expect(rulesOf("const url = 'https://host.example/api/x';")).toEqual([
      'api-url',
    ]);
    expect(rulesOf("const url = '/apiary';")).toEqual([]);
    expect(rulesOf("const url = '/docs/api/guide';")).toEqual([]);
  });

  test('authenticated headers and RPC clients are network clients', () => {
    expect(rulesOf('const h = clientAuthHeaders(auth);')).toEqual([
      'auth-headers',
    ]);
    expect(
      rulesOf("import { hc } from 'hono/client';\nconst rpc = hc<Api>(url);")
    ).toEqual(['rpc-client', 'rpc-client']);
  });
});

describe('the http-client packages count only when they hand out a client', () => {
  test.each([
    "import { useHttpClient } from '@pkgs/http-client-client-ts/solid';",
    "import { HttpClientProvider } from '@pkgs/http-client-client-ts/solid';",
    "import { createDeadlineFetch } from '@pkgs/http-client-shared-ts/deadline-fetch';",
    "import { globalHttpFetch } from '@pkgs/http-client-shared-ts/global';",
    "export * from '@pkgs/http-client-shared-ts/origin-aware-fetch';",
    "const load = () => import('@pkgs/http-client-shared-ts/scoped-http-client');",
  ])('%s', (text) => {
    expect(rulesOf(text)).toEqual(['http-client']);
  });

  test.each([
    "import type { HttpClient } from '@pkgs/http-client-shared-ts/types';",
    "import { type HttpClient } from '@pkgs/http-client-shared-ts/types';",
    "import { useOriginAvailability } from '@pkgs/http-client-client-ts/solid';",
    "import { HttpNetworkError } from '@pkgs/http-client-shared-ts/http-network-error';",
    "import { isHttpAbortError } from '@pkgs/http-client-shared-ts/errors';",
  ])('%s', (text) => {
    expect(rulesOf(text)).toEqual([]);
  });
});

describe('provider SDKs and vendor packages', () => {
  test.each([
    "import Stripe from 'stripe';",
    "import { loadStripe } from '@stripe/stripe-js';",
    "import { Paddle } from '@paddle/paddle-js';",
    "import { stripeProvider } from '@pkgs/billing-stripe-server-ts/provider';",
    "import { paddleApi } from '@pkgs/billing-paddle-shared-ts/paddle-api';",
    "import { google } from 'googleapis';",
    "import { OAuth2Client } from 'google-auth-library';",
    "import { Stripe } from '@crvouga/mockingbird-service-stripe';",
  ])('%s', (text) => {
    expect(rulesOf(text)).toEqual(['provider-sdk']);
  });

  test('the billing port and the auth port are not vendors', () => {
    expect(
      rulesOf(
        "import { useMembership } from '@pkgs/billing-root-shared-ts/membership';"
      )
    ).toEqual([]);
    expect(
      rulesOf(
        "import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/port';"
      )
    ).toEqual([]);
  });

  test('ordinary code uses nothing', () => {
    expect(rulesOf("import { createSignal } from 'solid-js';")).toEqual([]);
  });
});

describe('the diagnostic says what to do', () => {
  const [message] = violationsFor([
    { path: 'src/feature.ts', text: `\n${FETCHING}\n` },
  ]);

  test('it names the file, the line and the construct', () => {
    expect(message).toContain(`${PKG}/src/feature.ts:2:`);
    expect(message).toContain('[data-fetch]');
    expect(message).toContain('calls fetch (fetch(…))');
  });

  test('it points at queries, mutations and the document', () => {
    for (const phrase of [
      'defineQuery',
      'implementQuery',
      'createQuery',
      'defineMutation',
      'implementMutation',
      'useMutationOutcome',
      'libs/tools-harness-ts/scripts/data-boundaries.ts',
    ])
      expect(message).toContain(phrase);
  });

  test('a provider SDK is told to stay behind the server adapter', () => {
    const [vendor] = violationsFor([
      { path: 'src/pay.ts', text: "import Stripe from 'stripe';" },
    ]);
    expect(vendor).toContain('[data-provider-sdk]');
    expect(vendor).toContain('server-side provider adapter');
  });

  test('every use is reported, one line each', () => {
    const text = "const a = fetch('/x');\nconst b = new WebSocket('/y');";
    expect(violationsFor([{ path: 'src/two.ts', text }])).toHaveLength(2);
  });
});

describe('which packages and files are inspected', () => {
  test.each([
    ['libs/friends-client-ts', true],
    ['libs/auth-shared-ts', true],
    ['apps/product-client-ts', true],
    ['apps/product-ts', true],
    ['pkgs/feedback-client-ts', true],
    ['libs/billing-server-ts', false],
    ['libs/runtime-harness-ts', false],
    ['apps/product-api-ts', false],
    ['pkgs/http-client-shared-ts', false],
    ['pkgs/auth-inhouse-server-ts', false],
  ])('%s governed: %p', (pkg, governed) => {
    expect(isDataGoverned(pkg)).toBe(governed);
  });

  test('only production source under src is read', () => {
    const files = [
      'src/feature.ts',
      'src/feature.test.ts',
      'src/feature.stories.tsx',
      'src/storybook/fixture.ts',
      'src/types.d.ts',
      'tests/world.ts',
      'scripts/tool.ts',
    ].map((path) => ({ path, text: FETCHING }));
    expect(dataSources(files).map((file) => file.path)).toEqual([
      'src/feature.ts',
    ]);
  });

  test('a transport package is the transport, so it is not inspected', () => {
    expect(
      dataBoundaryViolations({
        pkgDir: 'pkgs/sync-engine-client-ts',
        files: [{ path: 'src/sync-http-client.ts', text: FETCHING }],
        owners: [],
        transportPackages: ['pkgs/sync-engine-client-ts'],
      })
    ).toEqual([]);
    expect(DATA_TRANSPORT_PACKAGES).toContain('pkgs/sync-engine-client-ts');
  });
});

describe('a registered file may keep its network client', () => {
  const owner: DataTransportOwner = {
    path: `${PKG}/src/feature.ts`,
    category: 'OBSERVABILITY',
    reason: 'delivers telemetry',
  };

  test('the same code in an unregistered file is refused', () => {
    const [refused] = violationsFor(
      [{ path: 'src/other.ts', text: FETCHING }],
      [owner]
    );
    expect(refused).toContain(`${PKG}/src/other.ts:1:`);
  });

  test('the registered file passes', () => {
    expect(
      violationsFor([{ path: 'src/feature.ts', text: FETCHING }], [owner])
    ).toEqual([]);
  });

  test('an entry whose file stopped using the network is stale', () => {
    const [message] = violationsFor(
      [{ path: 'src/feature.ts', text: 'export const load = () => 1;' }],
      [owner]
    );
    expect(message).toContain(owner.path);
    expect(message).toContain('stale transport owner');
    expect(message).toContain('delete the entry');
  });

  test('an entry whose file is gone is stale', () => {
    expect(violationsFor([], [owner])[0]).toContain('stale transport owner');
  });

  test('an entry in another package is that package to judge', () => {
    const elsewhere = { ...owner, path: 'libs/other-client-ts/src/a.ts' };
    expect(violationsFor([], [elsewhere])).toEqual([]);
  });

  test('an injected-client file may call its client but nothing else', () => {
    const injected: DataTransportOwner = {
      path: `${PKG}/src/feature.ts`,
      category: 'INJECTED_CLIENT',
      reason: 'calls only the HttpClient it is handed',
    };
    const calls = 'export const load = (http: H) => http.fetch(url);';
    const building = `${calls}\nexport const url = '/api/things';`;
    expect(
      violationsFor([{ path: 'src/feature.ts', text: calls }], [injected])
    ).toEqual([]);
    const [refused] = violationsFor(
      [{ path: 'src/feature.ts', text: building }],
      [injected]
    );
    expect(refused).toContain('[data-INJECTED_CLIENT]');
    expect(refused).toContain('builds an /api URL');
  });
});

describe('no category admits feature data that should be a query or mutation', () => {
  test('the categories are infrastructure only', () => {
    expect([...DATA_TRANSPORT_CATEGORIES].map(String).sort()).toEqual(
      [
        'AUTH_BOOTSTRAP',
        'BINARY_TRANSFER',
        'CONNECTIVITY_PROBE',
        'ENGINE_TRANSPORT',
        'INJECTED_CLIENT',
        'OBSERVABILITY',
        'PROVIDER_INGRESS',
        'ROOM_BOUNDARY',
      ].sort()
    );
  });

  test('every registered file still uses a network client', () => {
    const stale = DATA_TRANSPORT_OWNERS.filter(
      (entry) =>
        dataUses({
          path: entry.path,
          text: readFileSync(join(ROOT, entry.path), 'utf8'),
        }).length === 0
    );
    expect(stale.map((entry) => entry.path)).toEqual([]);
  });
});

describe('the registry is well formed', () => {
  test('one entry per file, each a source file under src', () => {
    const paths = DATA_TRANSPORT_OWNERS.map((owner) => owner.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) expect(path).toMatch(/\/src\/[^/].*\.tsx?$/);
  });

  test('every entry has a known category and a one-line reason', () => {
    for (const owner of DATA_TRANSPORT_OWNERS) {
      expect(DATA_TRANSPORT_CATEGORIES).toContain(owner.category);
      expect(owner.reason.length).toBeGreaterThan(10);
      expect(owner.reason).not.toContain('\n');
    }
  });

  test('billing owns no data path: only provider ingress and tooling are registered', () => {
    const billing = DATA_TRANSPORT_OWNERS.filter((owner) =>
      /billing/.test(owner.path)
    );
    expect(
      billing.filter((owner) => owner.category !== 'PROVIDER_INGRESS')
    ).toEqual([]);
  });

  test('every registered file exists', () => {
    const missing = DATA_TRANSPORT_OWNERS.filter((owner) => {
      try {
        readFileSync(join(ROOT, owner.path), 'utf8');
        return false;
      } catch {
        return true;
      }
    });
    expect(missing.map((owner) => owner.path)).toEqual([]);
  });
});

describe('package lint runs the check', () => {
  const lint = readFileSync(
    join(ROOT, 'libs/tools-harness-ts/scripts/lint-package.ts'),
    'utf8'
  );

  afterAll(() => removeTree(SCRATCH));

  test('a refusal says where an unavoidable exception is recorded', () => {
    expect(lint).toContain('${DATA_TRANSPORT_REGISTRY}');
    expect(DATA_TRANSPORT_REGISTRY).toBe(
      'libs/tools-harness-ts/scripts/data-transport-owners.ts'
    );
  });

  test('lint-package imports the check and the registry and runs it', () => {
    expect(lint).toContain("from './data-boundaries'");
    expect(lint).toContain("from './data-transport-owners'");
    expect(lint).toMatch(/^\s+dataBoundaryOk\(pkg, sources\),$/m);
  });

  test('the lint task is keyed on both files', () => {
    const turbo = readFileSync(join(ROOT, 'turbo.json'), 'utf8');
    expect(turbo).toContain('scripts/data-boundaries.ts');
    expect(turbo).toContain('scripts/data-transport-owners.ts');
  });

  test('a violation injected into a scratch copy of a package fails it', () => {
    const pkgDir = join(SCRATCH, PKG);
    const feature = join(pkgDir, 'src', 'feature.ts');
    mkdirSync(dirname(feature), { recursive: true });
    writeFileSync(feature, FETCHING);
    const files = [
      { path: 'src/feature.ts', text: readFileSync(feature, 'utf8') },
    ];
    const found = dataBoundaryViolations({
      pkgDir: PKG,
      files: dataSources(files),
      owners: DATA_TRANSPORT_OWNERS,
      transportPackages: DATA_TRANSPORT_PACKAGES,
    });
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(`${PKG}/src/feature.ts:1:`);
  });

  test('the same package without the violation is clean', () => {
    const files = [{ path: 'src/feature.ts', text: 'export const n = 1;' }];
    expect(
      dataBoundaryViolations({
        pkgDir: PKG,
        files: dataSources(files),
        owners: DATA_TRANSPORT_OWNERS,
        transportPackages: DATA_TRANSPORT_PACKAGES,
      })
    ).toEqual([]);
  });
});
