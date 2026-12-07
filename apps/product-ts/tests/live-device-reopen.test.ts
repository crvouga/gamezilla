import { expect, test } from 'bun:test';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { openDevice } from '../src/live-browser';
import {
  type LiveDevices,
  navigateLiveDevice,
} from '../src/live-journey-devices';
import { measureAppOpening } from '../src/measure-app-opening';
import { okReply, scriptedWorker } from './scripted-isolated-worker';

test.each([undefined, 'https://web.example/sso-callback'])(
  'waits for the new document after navigating to %s (regression: live-device-reopen-returns-before-new-document)',
  async (destination) => {
    let page: Record<string, unknown> = {};
    let pollsUntilCommit = -1;
    const worker = scriptedWorker(({ call }) => {
      if (call?.method === 'launch' || call?.method === 'navigate') {
        pollsUntilCommit = 3;
        return okReply(undefined);
      }
      if (call?.target !== 'view' || call.method !== 'evaluate')
        return okReply(call);
      if (pollsUntilCommit > 0 && --pollsUntilCommit === 0) page = {};
      if (pollsUntilCommit === 2)
        return { reply: { error: 'Navigation in progress' } };
      const script = String(call.args[0]);
      const assign = /^globalThis\.(\w+) = (.+)$/.exec(script);
      if (assign) {
        const [, key = '', json = ''] = assign;
        page[key] = JSON.parse(json);
        return { reply: { value: undefined } };
      }
      return { reply: { value: page[script.replace('globalThis.', '')] } };
    });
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
      await navigateLiveDevice(devices, device, destination);
      expect(pollsUntilCommit).toBe(0);
    } finally {
      await device.close();
    }
  }
);

function releasedPointerX(method: unknown, params: unknown): number | null {
  if (
    method === 'Input.dispatchMouseEvent' &&
    params !== null &&
    typeof params === 'object' &&
    'type' in params &&
    params.type === 'mouseReleased' &&
    'x' in params &&
    typeof params.x === 'number'
  )
    return params.x;
  return null;
}

test('a returning opening retries a menu tap lost during shell replacement', async () => {
  const origin = {
    webOrigin: 'https://web.example',
    apiOrigin: 'https://api.example',
  };
  const taps: number[] = [];
  let reads = 0;
  const worker = scriptedWorker(({ call }) => {
    const [method, params] = call?.args ?? [];
    const x = releasedPointerX(method, params);
    if (x !== null) taps.push(x);
    if (method !== 'Runtime.evaluate') return okReply(call);
    if (++reads > 30)
      return { reply: { error: 'Opening did not reach Settings' } };
    const target =
      taps.length < 2 ? Handles.statusCurrentUser : Handles.globalMenuSettings;
    const arrived = taps.length === 3;
    const nextX = [20, 30, 40][taps.length];
    return {
      reply: {
        value: {
          result: {
            value: {
              target:
                nextX === undefined ? null : { id: target, x: nextX, y: 25 },
              result: {
                settingsAtMs: arrived ? 300 : null,
                runtimeSettingsVisible: arrived,
                spinnerFrames: 0,
                spinnerAtMs: null,
                layoutShift: 0,
              },
            },
          },
        },
      },
    };
  });
  const device = await openDevice(origin, () => worker.process);
  try {
    const result = await measureAppOpening(origin, {
      host: device,
      guest: null,
      shown: null,
      previousPeers: [],
    });
    expect(result).toMatchObject({
      settingsAtMs: 300,
      runtimeSettingsVisible: true,
    });
    expect(taps).toEqual([20, 30, 40]);
  } finally {
    await device.close();
  }
});
