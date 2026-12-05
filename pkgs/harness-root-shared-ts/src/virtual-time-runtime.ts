import type { Timers } from '@pkgs/clock-shared-ts/types';
import { createSeededCreateId } from '@pkgs/uuid-shared-ts/seeded-create-id';
import type { VirtualClock } from './clock';
import { createVirtualClock } from './clock';
import { createRuntime } from './create-runtime';
import { createNetwork } from './network';
import type { Network, NetworkFaults } from './network-state';
import { RELIABLE_NETWORK } from './network-state';
import { createRngInternal } from './rng';
import type {
  Capability,
  Endpoint,
  Ports,
  Runtime,
  Session,
  VirtualTimeRuntimeOptions,
} from './runtime-types';
import { CapabilityError } from './runtime-types';
import type { Scheduler } from './scheduler-api';
import { createVirtualScheduler } from './scheduler-api';
import { createTimers } from './timers';
import type { TraceRecorder } from './trace';
import { createTraceRecorder } from './trace';

const VIRTUAL_CAPS: readonly Capability[] = [
  'virtualTime',
  'partition',
  'trace',
];

function makeEndpoint(network: Network, id: string): Endpoint {
  return {
    id,
    send(to, payload) {
      network.send(id, to, payload);
    },
    listen(deliver) {
      network.register(id, deliver);
    },
    unlisten() {
      network.unregister(id);
    },
  };
}

function wrapNetworkCaps(
  network: Network,
  caps: ReadonlySet<Capability>
): Network {
  const guard = () => {
    if (!caps.has('partition')) throw new CapabilityError('partition');
  };
  return {
    ...network,
    partition(a, b) {
      guard();
      network.partition(a, b);
    },
    heal(a, b) {
      guard();
      network.heal(a, b);
    },
    healAll() {
      guard();
      network.healAll();
    },
  };
}

type RngInternal = ReturnType<typeof createRngInternal>;

type VirtualWorld = {
  readonly clock: VirtualClock;
  readonly scheduler: Scheduler;
  readonly timers: Timers;
  readonly network: Network;
  readonly trace: TraceRecorder;
  readonly caps: ReadonlySet<Capability>;
  readonly startTime: number;
  readonly waitForIdleOverride: VirtualTimeRuntimeOptions['waitForIdle'];
  readonly advanceTimeOverride: VirtualTimeRuntimeOptions['advanceTime'];
  readonly forks: Map<string, Session<Ports>>;
  readonly disposeHooks: (() => void | Promise<void>)[];
  readonly lifecycle: { disposed: boolean };
};

function makeVirtualSession(
  world: VirtualWorld,
  name: string,
  rng: RngInternal
): Session<Ports> {
  const ports: Ports = {
    clock: world.clock,
    timers: world.timers,
    rng,
    createId: createSeededCreateId(rng._seeded.fork('ids').random),
    random: rng._seeded.fork('io').random,
    network: makeEndpoint(world.network, name),
  };
  const session: Session<Ports> = {
    ports,
    scheduler: world.scheduler,
    network: world.network,
    trace: world.trace,
    caps: world.caps,
    fork(childName) {
      const existing = world.forks.get(childName);
      if (existing !== undefined) return existing;
      const childRng = {
        ...rng.fork(childName),
        _seeded: rng._seeded.fork(childName),
      };
      const child = makeVirtualSession(world, childName, childRng);
      world.forks.set(childName, child);
      return child;
    },
    async waitForIdle() {
      if (world.waitForIdleOverride !== undefined) {
        await world.waitForIdleOverride(session);
        return;
      }
      await world.scheduler.waitForIdle();
    },
    async advanceTime(ms) {
      if (world.advanceTimeOverride !== undefined) {
        await world.advanceTimeOverride(session, ms);
        return;
      }
      await world.scheduler.advance(ms);
    },
    onDispose(fn) {
      world.disposeHooks.push(fn);
    },
    async dispose() {
      if (world.lifecycle.disposed) return;
      world.lifecycle.disposed = true;
      for (const fn of world.disposeHooks) await fn();
      for (const s of world.forks.values()) s.ports.network.unlisten();
      world.scheduler.underlying.reset(world.startTime);
    },
  };
  return session;
}

async function openVirtualSession(
  opts: VirtualTimeRuntimeOptions | undefined,
  caps: ReadonlySet<Capability>,
  faults: NetworkFaults,
  seed: number | bigint | string
): Promise<Session<Ports>> {
  const startTime = opts?.startTime ?? 0;
  const rootRng = createRngInternal(seed);
  const clock = createVirtualClock(startTime);
  const trace: TraceRecorder = createTraceRecorder();
  const scheduler = createVirtualScheduler({
    clock,
    choiceRng: rootRng._seeded.fork('sched'),
    trace,
  });
  const timers = createTimers(scheduler.underlying);
  const network = wrapNetworkCaps(
    createNetwork({
      scheduler: scheduler.underlying,
      rng: rootRng._seeded.fork('net'),
      faults,
      trace,
    }),
    caps
  );
  return makeVirtualSession(
    {
      clock,
      scheduler,
      timers,
      network,
      trace,
      caps,
      startTime,
      waitForIdleOverride: opts?.waitForIdle,
      advanceTimeOverride: opts?.advanceTime,
      forks: new Map(),
      disposeHooks: [],
      lifecycle: { disposed: false },
    },
    'root',
    rootRng
  );
}

export function virtualTimeRuntime(
  opts?: VirtualTimeRuntimeOptions
): Runtime<Ports> {
  const faults: NetworkFaults = opts?.network ?? RELIABLE_NETWORK;
  const caps = new Set<Capability>(VIRTUAL_CAPS);
  return createRuntime({
    caps,
    open: (seed) => openVirtualSession(opts, caps, faults, seed),
  });
}
