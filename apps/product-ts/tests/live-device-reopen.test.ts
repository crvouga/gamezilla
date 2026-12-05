import { expect, test } from 'bun:test';
import { openDevice } from '../src/live-browser';
import {
  type LiveDevices,
  navigateLiveDevice,
} from '../src/live-journey-devices';
import { okReply, scriptedWorker } from './scripted-isolated-worker';

// regression: live-device-reopen-returns-before-new-document
test('reopening a device returns only after the new page replaced the old one', async () => {
  let page: Record<string, unknown> = {};
  let pollsUntilCommit = -1;
  const worker = scriptedWorker(({ call }) => {
    if (call?.target === 'driver' && call.method === 'launch') {
      pollsUntilCommit = 3;
      return okReply(undefined);
    }
    if (call?.target !== 'view' || call.method !== 'evaluate')
      return okReply(call);
    if (pollsUntilCommit > 0 && --pollsUntilCommit === 0) page = {};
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
    await navigateLiveDevice(devices, device);
    expect(pollsUntilCommit).toBe(0);
  } finally {
    await device.close();
  }
});
