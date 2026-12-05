import { describe, expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import type { MotionSample } from '../src/ports';
import { ShakeControl } from '../src/shake';
import {
  BugReportStorage,
  type ShakePreference,
  type ShakePreferenceStore,
} from '../src/storage';
import { settle } from './support';

const SAMPLE_MS = 50;

type PhoneState = {
  store: ObjectStoreImplInMemory;
  opened: number;
  asksFirst: boolean;
  answer: boolean | null;
  asking: ((allowed: boolean) => void)[];
};

function createDurableShake(
  initial: ShakePreference | null = null
): ShakePreferenceStore {
  let saved = initial;
  return {
    read: () => saved,
    write: (value) => {
      saved = value;
    },
  };
}

function createPhone(
  store = new ObjectStoreImplInMemory(),
  durableShake?: ShakePreferenceStore
) {
  const { clock } = createHarnessClock();
  const feeling = new Set<(sample: MotionSample) => void>();
  const phone: PhoneState = {
    store,
    opened: 0,
    asksFirst: true,
    answer: null,
    asking: [],
  };
  const shake = new ShakeControl({
    motion: {
      available: true,
      get needsPermission() {
        return phone.asksFirst;
      },
      requestPermission: () =>
        phone.answer === null
          ? new Promise((resolve) => phone.asking.push(resolve))
          : Promise.resolve(phone.answer),
      subscribe(listener) {
        feeling.add(listener);
        return () => feeling.delete(listener);
      },
    },
    storage: new BugReportStorage(store, () => 'id', durableShake),
    clock,
    onShake: () => {
      phone.opened++;
    },
  });
  return Object.assign(phone, {
    shake,
    decide(allowed: boolean): void {
      phone.answer = allowed;
      for (const tell of phone.asking.splice(0)) tell(allowed);
    },
    shakeIt(): void {
      for (let sample = 0; sample < 12; sample++) {
        const x = sample % 2 === 0 ? 30 : -30;
        for (const listener of feeling) listener({ x, y: 0, z: 9.8 });
        clock.advance(SAMPLE_MS);
      }
    },
  });
}

describe('shake to report on a phone that asks first', () => {
  test('is on and waits for the person, and a shake opens nothing yet', async () => {
    const phone = createPhone();
    await phone.shake.ready;
    expect(phone.shake.state()).toBe('needs-permission');
    phone.shakeIt();
    expect(phone.opened).toBe(0);
  });

  test('opens a bug report on a shake once the person allows it', async () => {
    const phone = createPhone();
    const allowing = phone.shake.allow();
    phone.decide(true);
    await allowing;
    expect(phone.shake.state()).toBe('on');
    phone.shakeIt();
    expect(phone.opened).toBe(1);
  });

  test('stays on, and says so, when the person refuses', async () => {
    const phone = createPhone();
    const allowing = phone.shake.allow();
    phone.decide(false);
    await allowing;
    expect(phone.shake.state()).toBe('refused');
    phone.shakeIt();
    expect(phone.opened).toBe(0);
  });
});

describe('shake to report on a phone that asks first, once the person changes it', () => {
  test('turned back on is on at once, while the phone still waits for its answer', async () => {
    const phone = createPhone();
    await phone.shake.turnOff();
    expect(phone.shake.state()).toBe('off');
    const turningOn = phone.shake.turnOn();
    await settle();
    expect(phone.shake.state()).toBe('needs-permission');
    phone.decide(true);
    await turningOn;
    expect(phone.shake.state()).toBe('on');
  });

  test('turned off stays off when the phone is allowed afterwards', async () => {
    const phone = createPhone();
    await phone.shake.ready;
    const turningOn = phone.shake.turnOn();
    await settle();
    await phone.shake.turnOff();
    phone.decide(true);
    await turningOn;
    expect(phone.shake.state()).toBe('off');
    phone.shakeIt();
    expect(phone.opened).toBe(0);
    await phone.shake.turnOn();
    phone.shakeIt();
    expect(phone.opened).toBe(1);
  });

  test('allowed while off stays off', async () => {
    const phone = createPhone();
    await phone.shake.turnOff();
    const allowing = phone.shake.allow();
    phone.decide(true);
    await allowing;
    expect(phone.shake.state()).toBe('off');
  });

  test('stays as the person set it when the app is opened again', async () => {
    const phone = createPhone();
    const allowing = phone.shake.allow();
    phone.decide(true);
    await allowing;
    const reopened = createPhone(phone.store);
    reopened.answer = true;
    await reopened.shake.ready;
    expect(reopened.shake.state()).toBe('on');
    await reopened.shake.turnOff();
    const again = createPhone(phone.store);
    await again.shake.ready;
    expect(again.shake.state()).toBe('off');
  });
});

describe('shake to report on a phone that does not ask', () => {
  test('is on from the start', async () => {
    const phone = createPhone();
    phone.asksFirst = false;
    await phone.shake.ready;
    expect(phone.shake.state()).toBe('on');
    phone.shakeIt();
    expect(phone.opened).toBe(1);
  });
});

describe('shake to report durability and gesture rearm', () => {
  test('off and on preferences survive when the cache object store is wiped', async () => {
    const durable = createDurableShake();
    const first = createPhone(new ObjectStoreImplInMemory(), durable);
    await first.shake.turnOff();
    expect(durable.read()).toBe('off');

    const afterCacheWipe = createPhone(new ObjectStoreImplInMemory(), durable);
    await afterCacheWipe.shake.ready;
    expect(afterCacheWipe.shake.state()).toBe('off');

    const turningOn = afterCacheWipe.shake.turnOn();
    afterCacheWipe.decide(true);
    await turningOn;
    expect(durable.read()).toBe('on');

    const reopened = createPhone(new ObjectStoreImplInMemory(), durable);
    reopened.answer = true;
    await reopened.shake.ready;
    expect(reopened.shake.state()).toBe('on');
  });

  test('migrates a preference stored only in the object store into durable storage', async () => {
    const store = new ObjectStoreImplInMemory();
    const legacy = createPhone(store);
    await legacy.shake.turnOff();

    const durable = createDurableShake();
    const migrated = createPhone(store, durable);
    await migrated.shake.ready;
    expect(migrated.shake.state()).toBe('off');
    expect(durable.read()).toBe('off');
  });

  test('preserves saved on preference when startup permission check fails without a gesture and rearms on gesture', async () => {
    const durable = createDurableShake('on');
    const phone = createPhone(new ObjectStoreImplInMemory(), durable);
    // Simulate iOS Safari rejecting requestPermission on load (no user gesture)
    phone.answer = false;
    await phone.shake.ready;
    expect(phone.shake.state()).toBe('needs-permission');
    expect(durable.read()).toBe('on');

    // A failed passive rearm keeps waiting rather than refusing or clearing
    await phone.shake.rearm();
    expect(phone.shake.state()).toBe('needs-permission');
    expect(durable.read()).toBe('on');

    // A user gesture where iOS grants permission rearms shake automatically
    phone.answer = true;
    await phone.shake.rearm();
    expect(phone.shake.state()).toBe('on');
    phone.shakeIt();
    expect(phone.opened).toBe(1);
  });

  test('rearm does not prompt when the person has never opted in', async () => {
    const phone = createPhone();
    await phone.shake.ready;
    expect(phone.asking).toHaveLength(0);
    await phone.shake.rearm();
    expect(phone.asking).toHaveLength(0);
    expect(phone.shake.state()).toBe('needs-permission');
  });
});
