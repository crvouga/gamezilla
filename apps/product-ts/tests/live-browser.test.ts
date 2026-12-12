import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import {
  browserNetworkEvidence,
  readSyncResponseEvidence,
} from '@apps/product-ts/browser-network-evidence';
import { EVIDENCE_DIR, emulateOffline } from '@apps/product-ts/live-browser';
import { openBrowserTab } from '@apps/product-ts/live-browser-tab';
import { LIVE_CRASH_EVIDENCE_SCRIPT } from '@apps/product-ts/live-crash-evidence';
import {
  createJourneyBoardCapture,
  createJourneyStepRecorder,
  type JourneyStepView,
} from '@apps/product-ts/live-journey-step-evidence';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { LAYOUT_STABILITY_BINDING } from '@pkgs/layout-stability-shared-ts/layout-stability';
import { layoutStabilityScript } from '@pkgs/layout-stability-shared-ts/layout-stability-monitor';
import {
  readObjectBytes,
  readUtf8,
} from '@pkgs/object-store-root-shared-ts/helpers';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import {
  frameMonitorScript,
  MAIN_THREAD_FRAME_BINDING,
} from '@pkgs/ui-testing-bun-webview-server-ts/chrome-frame-monitor';

type NetworkListener = (event: { data: unknown }) => void;

function listenerFor(
  listeners: ReadonlyMap<string, NetworkListener>,
  name: string
): NetworkListener {
  return present(listeners.get(name), `a listener for ${name}`);
}

function eventName(line: string): unknown {
  const parsed: unknown = JSON.parse(line);
  return typeof parsed === 'object' && parsed !== null && 'event' in parsed
    ? parsed.event
    : undefined;
}

test('transport evidence keeps protocol failures without copying credentials or query strings', () => {
  const listeners = new Map<string, NetworkListener>();
  const view = {
    addEventListener: (name: string, listener: NetworkListener) =>
      listeners.set(name, listener),
  };
  const evidence = browserNetworkEvidence(view);
  listenerFor(
    listeners,
    'Network.requestWillBeSent'
  )({
    data: {
      requestId: 'one',
      request: { url: 'https://api.example/api/health?token=private-token' },
    },
  });
  listenerFor(
    listeners,
    'Network.responseReceived'
  )({
    data: {
      requestId: 'one',
      response: {
        status: 200,
        protocol: 'h2',
        headers: { 'set-cookie': 'private-cookie' },
      },
    },
  });
  listenerFor(
    listeners,
    'Network.loadingFailed'
  )({
    data: {
      requestId: 'one',
      errorText: 'net::ERR_HTTP2_PROTOCOL_ERROR',
      canceled: false,
    },
  });
  expect(evidence.map(eventName)).toEqual(['request', 'response', 'failed']);
  expect(evidence.join('\n')).toContain('ERR_HTTP2_PROTOCOL_ERROR');
  expect(evidence.join('\n')).not.toContain('private-');
});

// regression: live-network-evidence-competes-for-cdp
test('network observation leaves the gesture CDP channel alone until failure collection', async () => {
  const listeners = new Map<string, NetworkListener>();
  let calls = 0;
  const view = {
    addEventListener: (name: string, listener: NetworkListener) =>
      listeners.set(name, listener),
    cdp: async () => {
      calls++;
      return {
        body: JSON.stringify({
          responses: [
            {
              status: 'ok',
              checkpoint: '3',
              tables: { games: [{ id: 'private-id', deleted_at: null }] },
            },
          ],
        }),
      };
    },
  };
  const evidence = browserNetworkEvidence(view);
  listenerFor(
    listeners,
    'Network.requestWillBeSent'
  )({
    data: {
      requestId: 'query',
      request: { url: 'https://api.example/api/query' },
    },
  });
  listenerFor(
    listeners,
    'Network.loadingFinished'
  )({
    data: { requestId: 'query' },
  });
  expect(calls).toBe(0);
  const responses = await readSyncResponseEvidence(view, evidence);
  expect(calls).toBe(1);
  expect(responses.join('\n')).toContain('games');
  expect(responses.join('\n')).not.toContain('private-id');
});

// regression: health-journey-evidence-outside-package
test('live journey evidence lives in the package directory uploaded by CI', () => {
  expect(EVIDENCE_DIR).toBe(
    join(import.meta.dir, '../.cache/critical-journeys')
  );
});

// regression: health-macos-offline-network
// regression: recorded-desktop-viewport-includes-chrome-toolbar
// regression: health-profile-deleted-between-devices
function fakeChromeView(
  backend: string,
  commands: { method: string; params: unknown }[],
  onClose: () => void
) {
  return Object.assign(new EventTarget(), {
    navigate: async () => {},
    url: 'about:blank',
    addEventListener: () => {},
    evaluate: async () => 'active',
    click: async () => {},
    press: async () => {},
    screenshot: async () => Buffer.alloc(0),
    cdp: async (method: string, params: unknown) => {
      if (backend !== 'chrome') throw new Error('WebKit has no CDP');
      commands.push({ method, params });
    },
    close: onClose,
  });
}

const FRESH_DESKTOP_TAB_COMMANDS = [
  {
    method: 'Emulation.setDeviceMetricsOverride',
    params: {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    },
  },
  {
    method: 'Page.addScriptToEvaluateOnNewDocument',
    params: { source: LIVE_CRASH_EVIDENCE_SCRIPT },
  },
  { method: 'Network.enable', params: undefined },
  { method: 'Page.enable', params: undefined },
  { method: 'Runtime.enable', params: undefined },
  {
    method: 'Runtime.addBinding',
    params: { name: LAYOUT_STABILITY_BINDING },
  },
  {
    method: 'Page.addScriptToEvaluateOnNewDocument',
    params: { source: layoutStabilityScript() },
  },
  { method: 'Page.enable', params: undefined },
  { method: 'Runtime.enable', params: undefined },
  {
    method: 'Runtime.addBinding',
    params: { name: MAIN_THREAD_FRAME_BINDING },
  },
  {
    method: 'Page.addScriptToEvaluateOnNewDocument',
    params: { source: frameMonitorScript() },
  },
  {
    method: 'Network.emulateNetworkConditions',
    params: {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    },
  },
];

test('a fresh live device can cut its network through Chrome', async () => {
  const commands: { method: string; params: unknown }[] = [];
  let closed = false;
  const device = await openBrowserTab(
    { webOrigin: 'https://web.example', apiOrigin: 'https://api.example' },
    (options) => {
      expect(options.dataStore).toBe('ephemeral');
      expect(options.backend).toEqual({ type: 'chrome', url: false });
      const backend =
        typeof options.backend === 'object'
          ? options.backend.type
          : (options.backend ?? 'webkit');
      return fakeChromeView(backend, commands, () => {
        closed = true;
      });
    },
    'desktop'
  );
  try {
    await emulateOffline(device.view);
    expect(commands).toEqual(FRESH_DESKTOP_TAB_COMMANDS);
  } finally {
    await device.close();
  }
  expect(closed).toBe(true);
});

const SUCCESS_STEP = { keyword: 'When ', text: 'the person opens a space' };

function successfulStepView(): JourneyStepView {
  return {
    evaluate: async () => 'https://example.test/space/one?token=secret#secret',
    screenshot: async () => new Uint8Array([137, 80, 78, 71]),
  };
}

test('a match inside one journey step records its first visible board once', async () => {
  const store = new ObjectStoreImplInMemory();
  const capture = createJourneyBoardCapture('connect-four', store);
  let visible = false;
  const view = {
    ...successfulStepView(),
    evaluate: async (script: string) =>
      script === 'location.href'
        ? 'https://example.test/space/one'
        : script.startsWith('Array.from')
          ? visible
          : [],
  };
  await capture(view, 'open room');
  expect(
    await readUtf8(store, 'connect-four.board/steps/0001.json')
  ).toBeNull();
  visible = true;
  await capture(view, 'drop first disc');
  await capture(view, 'drop second disc');
  expect(
    JSON.parse(
      present(
        await readUtf8(store, 'connect-four.board/steps/0001.json'),
        'the first board step record'
      )
    )
  ).toMatchObject({
    action: 'Board after drop first disc',
    screenshot: 'connect-four.board/steps/0001.png',
  });
  expect(
    await readUtf8(store, 'connect-four.board/steps/0002.json')
  ).toBeNull();
});

test('successful journey step evidence follows completed actions and preserves ordered screenshots', async () => {
  const store = new ObjectStoreImplInMemory();
  let shown: JourneyStepView | null = null;
  const record = createJourneyStepRecorder('space.open', store, () => shown);
  expect(await record(SUCCESS_STEP, async () => 'before browser')).toBe(
    'before browser'
  );
  const result = await record(SUCCESS_STEP, async () => {
    shown = successfulStepView();
    return 'completed';
  });
  expect(result).toBe('completed');
  expect(
    JSON.parse(
      present(
        await readUtf8(store, 'space.open/steps/0001.json'),
        'the first space step record'
      )
    )
  ).toEqual({
    scenarioId: 'space.open',
    index: 1,
    action: 'When the person opens a space',
    status: 'passed',
    url: null,
    screenshot: null,
  });
  expect(
    JSON.parse(
      present(
        await readUtf8(store, 'space.open/steps/0002.json'),
        'the second space step record'
      )
    )
  ).toEqual({
    scenarioId: 'space.open',
    index: 2,
    action: 'When the person opens a space',
    status: 'passed',
    url: 'https://example.test/space/one',
    screenshot: 'space.open/steps/0002.png',
  });
  expect(await readObjectBytes(store, 'space.open/steps/0002.png')).toEqual(
    new Uint8Array([137, 80, 78, 71])
  );
  const other = createJourneyStepRecorder('space.leave', store, () => shown);
  await other(SUCCESS_STEP, async () => undefined);
  expect(await readUtf8(store, 'space.leave/steps/0001.json')).not.toBeNull();
});

test('successful journey step evidence is inert when disabled and never captures a failed step', async () => {
  const cause = new Error('step failed');
  const unexpectedView = () => {
    throw new Error('must not read browser');
  };
  const disabled = createJourneyStepRecorder('disabled', null, unexpectedView);
  expect(await disabled(SUCCESS_STEP, async () => 42)).toBe(42);
  await expect(
    disabled(SUCCESS_STEP, async () => {
      throw cause;
    })
  ).rejects.toBe(cause);
  const store = new ObjectStoreImplInMemory();
  const enabled = createJourneyStepRecorder('failed', store, unexpectedView);
  await expect(
    enabled(SUCCESS_STEP, async () => {
      throw cause;
    })
  ).rejects.toBe(cause);
  expect(await readUtf8(store, 'failed/steps/0001.json')).toBeNull();
  expect(await readObjectBytes(store, 'failed/steps/0001.png')).toBeNull();
});

test('successful journey step evidence cannot claim a screenshot when capture fails', async () => {
  const store = new ObjectStoreImplInMemory();
  const captureFailure = new Error('browser capture unavailable');
  const record = createJourneyStepRecorder('capture', store, () => ({
    ...successfulStepView(),
    screenshot: async () => {
      throw captureFailure;
    },
  }));
  await expect(record(SUCCESS_STEP, async () => undefined)).rejects.toBe(
    captureFailure
  );
  expect(await readUtf8(store, 'capture/steps/0001.json')).toBeNull();
});

// regression: wide-live-stage-crops-board
// regression: live-stage-clips-countdown-and-deal-outline
test.each([
  [
    'connect-four-game.two-people-share-the-completed-game',
    'Column 6 bottom cell',
  ],
  [
    'light-cycles-start.a-fresh-guest-begins-the-chosen-light-cycles-game-with-bots-light-cycles-quad',
    'Light Cycles arena',
  ],
  [
    'connect-four-game.two-people-share-the-completed-game',
    'First-move countdown',
  ],
  [
    'hearts-first-trick.a-fresh-guest-passes-three-cards-and-sees-the-first-trick-taken',
    'Deal outline',
  ],
])(
  '%s retains the captured screen and identifies the clipped playing area or label',
  async (scenario, name) => {
    const store = new ObjectStoreImplInMemory();
    const parts = [
      {
        name,
        part: { left: 48, right: 208, top: 52, bottom: 72 },
        room: { left: 0, right: 390, top: 32, bottom: 64 },
      },
    ];
    const view = {
      evaluate: async (script: string) => {
        if (script === 'location.href') return 'https://example.test/game';
        return script.startsWith('Array.from') ? true : parts;
      },
      screenshot: async () => new Uint8Array([137, 80, 78, 71]),
    };
    await expect(
      createJourneyBoardCapture(scenario, store)(view, 'enter the game')
    ).rejects.toThrow(name);
    expect(
      await readObjectBytes(store, `${scenario}.board/steps/0001.png`)
    ).not.toBeNull();
    expect(
      JSON.parse(
        present(
          await readUtf8(store, `${scenario}.board/steps/geometry.json`),
          `${scenario} geometry`
        )
      )
    ).toEqual(parts);
  }
);

// regression: live-crash-screen-loses-underlying-exception
test('a handled product crash records its message, stack and cause in browser evidence', () => {
  const lines: string[] = [];
  const document = new EventTarget();
  runInNewContext(LIVE_CRASH_EVIDENCE_SCRIPT, {
    document,
    Error,
    console: { error: (line: string) => lines.push(line) },
  });
  const error = new Error('space link render failed', {
    cause: new Error('saved row unavailable'),
  });
  document.dispatchEvent(new CustomEvent('product-crash', { detail: error }));
  expect(lines).toHaveLength(1);
  expect(JSON.parse(lines[0] ?? '')).toEqual({
    event: 'product-crash',
    message: error.message,
    stack: error.stack,
    cause: 'Error: saved row unavailable',
  });
});
