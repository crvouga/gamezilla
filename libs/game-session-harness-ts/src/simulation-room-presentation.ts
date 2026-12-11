import { connectRoomSimulation } from '@libs/game-session-client-ts/room-simulation-session';
import type { GameRegistration } from '@libs/game-session-shared-ts/game-definition';
import { GameSessionsAttr } from '@libs/game-session-shared-ts/game-session-state';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import type { RoomFaultProfile } from '@pkgs/room-root-harness-ts/network';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { networkDeviceRoom } from './network-device-room';

export { networkDeviceRoom, simulationInputOf } from './network-device-room';

export function connectSimulationRoomFixture(
  game: GameRegistration,
  options: Omit<
    Parameters<typeof connectRoomSimulation>[0],
    'game' | 'rules' | 'clientId'
  >
) {
  const current = GameSessionsAttr.from(options.room.getSnapshot()).current;
  if (current === null) throw new Error('The simulation room has no game');
  return connectRoomSimulation({
    ...options,
    clientId: options.owner,
    room: networkDeviceRoom(options.room, options.owner),
    frames: options.frames ?? virtualFrames(options),
    game: current,
    rules: createTurnGames([game.registration]),
  });
}

type Timers = Session['ports']['timers'];

export type RealtimeDeviceProfile = {
  readonly network: RoomFaultProfile;
  readonly storageMs: number;
  readonly timerLateMs: number;
  readonly displayHz: number;
  readonly seconds: number;
};

export function browserTimers(
  timers: Timers,
  random: () => number,
  lateMs: number
): Timers {
  return {
    ...timers,
    setTimeout: (fn, ms) =>
      timers.setTimeout(fn, Math.ceil(ms) + random() * lateMs),
  };
}

export type DisplayFrames = ReturnType<typeof displayFrames>;

export function displayFrames(timers: Timers, now: () => number, hz: number) {
  const interval = 1000 / hz;
  const callbacks = new Map<number, (at: number) => void>();
  let next = 0;
  let ticker: unknown = null;
  const listeners = new Set<(at: number) => void>();
  const vsync = () => {
    const at = now();
    const due = [...callbacks.values()];
    callbacks.clear();
    for (const callback of due) callback(at);
    for (const listener of listeners) listener(at);
  };
  const startTicking = () => {
    ticker = timers.setInterval(vsync, interval);
  };
  const alignment = timers.setTimeout(
    startTicking,
    Math.ceil(now() / interval) * interval - now()
  );
  return {
    requestAnimationFrame: (callback: (at: number) => void) => {
      callbacks.set(++next, callback);
      return next;
    },
    cancelAnimationFrame: (id: number) => {
      callbacks.delete(id);
    },
    onVsync: (listener: (at: number) => void) => listeners.add(listener),
    stop: () => {
      timers.clearTimeout(alignment);
      if (ticker !== null) timers.clearInterval(ticker);
    },
  };
}

export function slowLiveStorage<
  R extends { saveLiveCheckpoint: (payload: never) => Promise<boolean> },
>(room: R, session: Session, storageMs: number): R {
  return new Proxy(room, {
    get(target, key) {
      const value = Reflect.get(target, key, target) as unknown;
      if (key === 'saveLiveCheckpoint')
        return (payload: Parameters<R['saveLiveCheckpoint']>[0]) =>
          new Promise<boolean>((resolve, reject) => {
            session.ports.timers.setTimeout(() => {
              room.saveLiveCheckpoint(payload).then(resolve, reject);
            }, session.ports.random() * storageMs);
          });
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

export type Percentiles = {
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
  readonly count: number;
};

export function percentiles(values: readonly number[]): Percentiles {
  if (values.length === 0)
    return {
      p50: Number.NaN,
      p95: Number.NaN,
      p99: Number.NaN,
      max: Number.NaN,
      count: 0,
    };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) =>
    present(
      sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)],
      'sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)]'
    );
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return {
    p50: round(at(0.5)),
    p95: round(at(0.95)),
    p99: round(at(0.99)),
    max: round(present(sorted.at(-1), 'sorted.at(-1)')),
    count: sorted.length,
  };
}

export function virtualFrames(time: {
  readonly clock: { readonly now: () => number };
  readonly timers: Timers;
}) {
  const interval = 1000 / 60;
  const callbacks = new Map<number, (at: number) => void>();
  let next = 0;
  let timer: unknown = null;
  const refresh = () => {
    timer = null;
    const due = [...callbacks.values()];
    callbacks.clear();
    const at = time.clock.now();
    for (const callback of due) callback(at);
  };
  return {
    requestAnimationFrame: (callback: (at: number) => void) => {
      callbacks.set(++next, callback);
      if (timer === null) {
        const now = time.clock.now();
        const at = (Math.floor(now / interval) + 1) * interval;
        timer = time.timers.setTimeout(refresh, at - now);
      }
      return next;
    },
    cancelAnimationFrame: (handle: number) => {
      callbacks.delete(handle);
      if (callbacks.size === 0 && timer !== null) {
        time.timers.clearTimeout(timer);
        timer = null;
      }
    },
  };
}
