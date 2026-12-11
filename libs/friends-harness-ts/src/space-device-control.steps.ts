import { expect } from 'bun:test';
import { Given, Step, Then } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { cutConnection, otherDevice } from '@libs/harness-ts/platform';
import {
  deviceControlExplanation,
  deviceControlStatus,
  useThisDevice,
  useThisDeviceDisabled,
} from '@libs/spaces-harness-ts/space-device-control-ui';

Step(
  '{actor} chooses Use this device on her other device',
  async (w, actor: Actor) => {
    await w.s.apply(useThisDevice, otherDevice(actor));
    await w.s.until((s) => deviceControlStatus(s, otherDevice(actor)), {
      pred: (status) => status === 'controlling',
      maxMs: 15_000,
    });
  }
);
Step(
  '{actor} chooses Use this device on her phone',
  async (w, actor: Actor) => {
    await w.s.apply(useThisDevice, actor);
    await w.s.until((s) => deviceControlStatus(s, actor), {
      pred: (status) => status === 'controlling',
      maxMs: 15_000,
    });
  }
);
Step(
  "{actor}'s phone is her controlling device in the space",
  async (w, actor: Actor) => {
    expect(
      await w.s.until((s) => deviceControlStatus(s, actor), {
        pred: (status) => status === 'controlling',
        maxMs: 15_000,
      })
    ).toBe('controlling');
  }
);
Then(
  "{actor}'s other device is her controlling device in the space",
  async (w, actor: Actor) => {
    expect(
      await w.s.until((s) => deviceControlStatus(s, otherDevice(actor)), {
        pred: (status) => status === 'controlling',
        maxMs: 15_000,
      })
    ).toBe('controlling');
  }
);
Then(
  "{actor}'s phone says another device controls",
  async (w, actor: Actor) => {
    const text = await w.s.until((s) => deviceControlExplanation(s, actor), {
      pred: (text) => text?.includes('Another device is in control.') === true,
      maxMs: 15_000,
    });
    expect(text).toContain('Another device is in control.');
  }
);
Then(
  "{actor}'s other device says another device controls",
  async (w, actor: Actor) => {
    const text = await w.s.until(
      (s) => deviceControlExplanation(s, otherDevice(actor)),
      {
        pred: (text) =>
          text?.includes('Another device is in control.') === true,
        maxMs: 15_000,
      }
    );
    expect(text).toContain('Another device is in control.');
  }
);

Given("{actor}'s other device is offline", async (w, actor: Actor) => {
  await cutConnection(w, otherDevice(actor));
  await w.s.until((s) => deviceControlStatus(s, otherDevice(actor)), {
    pred: (status) => status === 'offline',
    maxMs: 15_000,
  });
});
Step(
  '{actor} tries Use this device on her other device',
  async (w, actor: Actor) => {
    await w.s.apply(useThisDevice, otherDevice(actor));
  }
);
Then(
  "{actor}'s other device is told taking control needs a connection",
  async (w, actor: Actor) => {
    expect(
      await w.s.read(deviceControlExplanation, otherDevice(actor))
    ).toContain('Reconnect to use this device.');
    expect(await w.s.read(useThisDeviceDisabled, otherDevice(actor))).toBe(
      true
    );
  }
);
