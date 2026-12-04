import { expect, test } from 'bun:test';
import { openDevice } from '@apps/product-ts/live-browser';
import {
  actOnLiveDevice,
  type LiveDevices,
  navigateLiveDevice,
  openGuestDevice,
  runLiveCleanups,
} from '@apps/product-ts/live-journey-devices';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type { BrowserCall } from '@pkgs/ui-testing-bun-webview-server-ts/remote-browser-driver';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import fc from 'fast-check';
import { okReply, scriptedWorker } from './scripted-isolated-worker';

// regression: live-guest-clears-host-storage
test('a link guest uses an isolated process and keeps it across navigations', async () => {
  const worker = controlled();
  const target = {
    webOrigin: 'https://web.example',
    apiOrigin: 'https://api.example',
    googleAuthorizationOrigin: 'https://accounts.google.com',
    oauthCallbackOrigin: 'https://api.example',
    http: {
      fetch: async () => {
        throw new Error('unexpected HTTP');
      },
    },
  };
  let opened = 0;
  const devices: LiveDevices = {
    host: null,
    guest: null,
    shown: null,
    previousPeers: [],
  };
  const open = async () => {
    opened++;
    return openDevice(target, () => worker.process);
  };
  try {
    await openGuestDevice(target, devices, '/space/one', open);
    await openGuestDevice(target, devices, '/space/two', open);
    expect(opened).toBe(1);
    expect(devices.shown).toBe(devices.guest);
    expect(
      worker.calls
        .filter((call) => call.method === 'navigate')
        .map((call) => call.args)
    ).toEqual([
      ['https://web.example/space/one'],
      ['https://web.example/space/two'],
    ]);
  } finally {
    await devices.guest?.close();
  }
});

function controlled(
  focus?: { activate(): void; interact(): void },
  refusal?: (call: BrowserCall) => string | undefined
) {
  const calls: BrowserCall[] = [];
  const worker = scriptedWorker(({ call }) => {
    if (call === undefined) return okReply(call);
    calls.push(call);
    if (call.target === 'node') focus?.interact();
    if (call.target === 'view' && call.args[0] === 'Page.bringToFront')
      focus?.activate();
    const refused = refusal?.(call);
    if (refused !== undefined) return { reply: { error: refused } };
    if (call.method === 'evaluate' && call.args[0] === 'fail')
      return { fail: 'The browser exited' };
    return okReply(call);
  });
  return {
    process: worker.process,
    calls,
    terminated: worker.terminated,
    disconnected: worker.disconnected,
  };
}

// regression: release-fresh-host-shared-profile
test('the Word Tiles host opens a fresh profile after the Numberlink host closes', async () => {
  const target = {
    webOrigin: 'http://127.0.0.1:33251',
    apiOrigin: 'http://127.0.0.1:33193',
  };
  const workers: ReturnType<typeof controlled>[] = [];
  const spawn = () => {
    const child = controlled();
    workers.push(child);
    return child.process;
  };

  const numberlink = await openDevice(target, spawn);
  await numberlink.driver.launch();
  await numberlink.close();
  expect(workers[0]?.terminated()).toBe(true);

  const wordTiles = await openDevice(target, spawn);
  try {
    await wordTiles.driver.launch();
    expect(workers).toHaveLength(2);
    expect(workers[0]?.calls.map((call) => call.method)).toEqual([
      'launch',
      'close',
    ]);
    expect(workers[1]?.calls.map((call) => call.method)).toEqual(['launch']);
  } finally {
    await wordTiles.close();
  }
  expect(workers[1]?.terminated()).toBe(true);
});

// regression: isolated-browser-failure-loses-gesture
test('journey diagnostics retain a remote failure’s method and control without arguments', async () => {
  const worker = controlled(undefined, (call) =>
    call.method === 'expect.text' ? 'Timed out waiting for text' : undefined
  );
  const device = await openDevice(
    { webOrigin: 'https://web.example', apiOrigin: 'https://api.example' },
    () => worker.process
  );
  try {
    const message = String(
      await device.driver
        .get('game-session')
        .get('game-session-black-release')
        .expect.text('private argument', { timeoutMs: 20000 })
        .catch(String)
    );
    expect(message).toContain(
      'node game-session/game-session-black-release expect.text'
    );
    expect(message).toContain('Timed out waiting for text');
    expect(message).not.toContain('private argument');
    expect(message).not.toContain('20000');
  } finally {
    await device.close();
  }
});
// regression: isolated-browser-optional-gesture-arguments
test('isolated devices preserve scoped gestures and release their process on close', async () => {
  const worker = controlled();
  const device = await openDevice(
    { webOrigin: 'https://web.example', apiOrigin: 'https://api.example' },
    () => worker.process
  );
  await device.driver.get('board').get('column-2').tap();
  expect(device.apiOrigin).toBe('https://api.example');
  expect(device.network).toEqual([
    '{"event":"request","url":"https://api.example/api/health"}',
  ]);
  expect(await device.driver.get('disc').text()).toBe('A real disc');
  await device.driver.get('result').expect.visible({ timeoutMs: 2000 });
  expect(worker.calls[0]).toEqual({
    target: 'node',
    path: ['board', 'column-2'],
    method: 'tap',
    args: [],
  });
  expect(worker.calls.at(-1)?.method).toBe('expect.visible');
  await device.close();
  expect(worker.terminated()).toBe(true);
  expect(worker.disconnected()).toBe(2);
});
test('a failed isolated browser rejects pending work and still tears down', async () => {
  const worker = controlled();
  const device = await openDevice(
    { webOrigin: 'https://web.example', apiOrigin: 'https://api.example' },
    () => worker.process
  );
  await expect(device.view.evaluate('fail')).rejects.toThrow(
    'The browser exited'
  );
  await device.close();
  expect(worker.terminated()).toBe(true);
});

// regression: isolated-browser-file-selection
test('isolated devices forward file contents to the selected input', async () => {
  const worker = controlled();
  const device = await openDevice(
    { webOrigin: 'https://web.example', apiOrigin: 'https://api.example' },
    () => worker.process
  );
  const file = { name: 'puzzles.csv', bytes: [73, 100, 10] };
  await device.driver.get('settings').get('source').selectFile(file);
  expect(worker.calls.at(-1)).toEqual({
    target: 'node',
    path: ['settings', 'source'],
    method: 'selectFile',
    args: [file],
  });
  await device.close();
});

async function switchDevices(order: readonly boolean[]): Promise<number> {
  let active = 1;
  let reads = 0;
  const workers = [0, 1].map((id) =>
    controlled({
      activate: () => {
        active = id;
      },
      interact: () => {
        expect(active).toBe(id);
        reads++;
      },
    })
  );
  const target = {
    webOrigin: 'https://web.example',
    apiOrigin: 'https://api.example',
  };
  const host = await openDevice(
    target,
    () => present(workers[0], 'browser worker 0').process
  );
  const peer = await openDevice(
    target,
    () => present(workers[1], 'browser worker 1').process
  );
  const devices: LiveDevices = {
    host,
    guest: peer,
    shown: peer,
    previousPeers: [],
  };
  try {
    for (const second of order)
      await actOnLiveDevice(devices, second ? peer : host, async (ui) => {
        expect(await ui.get('multiplayer-game').text()).toBe('A real disc');
      });
    return reads;
  } finally {
    await host.close();
    await peer.close();
  }
}

// regression: live-journey-background-device
test('returning from the peer activates the host before observing or playing its game', async () => {
  expect(await switchDevices([false, true, false])).toBe(3);
});

test('every device switch activates the selected person before reading their page', async () => {
  await assertProperty(
    'live journey device activation',
    fc.asyncProperty(
      fc.array(fc.boolean(), { minLength: 1, maxLength: 20 }),
      async (order) => {
        expect(await switchDevices(order)).toBe(order.length);
      }
    )
  );
});

function cleanupsAfterPeer(): Map<string, (ui: Driver) => Promise<void>> {
  return new Map([
    [
      'first',
      async (ui: Driver) => {
        await ui.get('multiplayer-game').text();
        throw new Error('first cleanup failed');
      },
    ],
    [
      'second',
      async (ui: Driver) => {
        await ui.get('multiplayer-game').text();
      },
    ],
  ]);
}

// regression: live-cleanup-on-background-device
test('cleanups after the peer acted last run on the activated host page', async () => {
  let active = 1;
  let reads = 0;
  const workers = [0, 1].map((id) =>
    controlled({
      activate: () => {
        active = id;
      },
      interact: () => {
        expect(active).toBe(id);
        reads++;
      },
    })
  );
  const target = {
    webOrigin: 'https://web.example',
    apiOrigin: 'https://api.example',
  };
  const host = await openDevice(
    target,
    () => present(workers[0], 'browser worker 0').process
  );
  const peer = await openDevice(
    target,
    () => present(workers[1], 'browser worker 1').process
  );
  const devices: LiveDevices = {
    host,
    guest: peer,
    shown: peer,
    previousPeers: [],
  };
  const failures: string[] = [];
  try {
    const failure = await runLiveCleanups(
      devices,
      cleanupsAfterPeer(),
      (key) => {
        failures.push(key);
      }
    );
    expect(reads).toBe(2);
    expect(failures).toEqual(['first']);
    expect(String(failure)).toContain('first cleanup failed');
  } finally {
    await host.close();
    await peer.close();
  }
});

// regression: live-offline-reopen-background-startup
test('offline reopening and space navigation activate the device before document startup', async () => {
  const worker = controlled();
  const device = await openDevice(
    { webOrigin: 'https://web.example', apiOrigin: 'https://api.example' },
    () => worker.process
  );
  const devices: LiveDevices = {
    host: device,
    guest: null,
    shown: null,
    previousPeers: [],
  };
  try {
    const start = worker.calls.length;
    await navigateLiveDevice(devices, device);
    await navigateLiveDevice(
      devices,
      device,
      'https://web.example/space/saved'
    );
    expect(
      worker.calls
        .slice(start)
        .filter(({ method }) => method !== 'evaluate')
        .map(({ target, method, args }) => [target, method, args])
    ).toEqual([
      ['view', 'cdp', ['Page.bringToFront', {}]],
      ['driver', 'launch', []],
      ['view', 'cdp', ['Page.bringToFront', {}]],
      ['view', 'navigate', ['https://web.example/space/saved']],
    ]);
    expect(devices.shown).toBe(device);
  } finally {
    await device.close();
  }
});
