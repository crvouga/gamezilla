import { expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import {
  DoAlarmHub,
  persistScheduleUpsert,
} from '@pkgs/room-adapter-durable-object-shared-ts/do-schedule';
import { AddOne } from '@pkgs/room-root-harness-ts/game-room';
import { assertRoomModuleName } from '@pkgs/room-root-shared-ts/types';
import fc from 'fast-check';
import { MemoryKv } from './memory-kv';

const CLOCKS = assertRoomModuleName('clocks');
const BOTS = assertRoomModuleName('bots');
const MODULES = [CLOCKS, BOTS] as const;

class AlarmKv extends MemoryKv {
  alarm: number | null = null;

  async setAlarm(ms: number): Promise<void> {
    this.alarm = ms;
  }

  async deleteAlarm(): Promise<void> {
    this.alarm = null;
  }
}

async function persisted(kv: AlarmKv, moduleName: string, at: number) {
  await persistScheduleUpsert(kv, assertRoomModuleName(moduleName), {
    id: `${moduleName}-${String(at)}`,
    at,
    payload: AddOne({}),
  });
}

// regression: do-alarm-ignores-unloaded-module-schedules
test('a module that arms a later wake, or none, never pushes back the wake another module saved before the object restarted', async () => {
  const kv = new AlarmKv();
  await persisted(kv, 'bots', 5_000);
  const restarted = new DoAlarmHub(kv, MODULES);

  await restarted.setModuleEarliest('clocks', 9_000);
  expect(kv.alarm).toBe(5_000);

  await restarted.setModuleEarliest('clocks', null);
  expect(kv.alarm).toBe(5_000);
});

test('the alarm is always the earliest wake saved by any registered module, whichever modules this instance has loaded', async () => {
  await assertProperty(
    'alarm covers every saved schedule',
    fc.asyncProperty(
      fc.array(fc.integer({ min: 1, max: 1_000_000 }), { maxLength: 4 }),
      fc.array(fc.integer({ min: 1, max: 1_000_000 }), { maxLength: 4 }),
      fc.option(fc.integer({ min: 1, max: 1_000_000 })),
      async (clockWakes, botWakes, clocksArms) => {
        const kv = new AlarmKv();
        for (const at of clockWakes) await persisted(kv, 'clocks', at);
        for (const at of botWakes) await persisted(kv, 'bots', at);
        const hub = new DoAlarmHub(kv, MODULES);
        await hub.setModuleEarliest('clocks', clocksArms);
        const due = [...botWakes, ...(clocksArms === null ? [] : [clocksArms])];
        expect(kv.alarm).toBe(due.length === 0 ? null : Math.min(...due));
      }
    )
  );
});
