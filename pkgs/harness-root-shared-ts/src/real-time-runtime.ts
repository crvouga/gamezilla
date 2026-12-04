// @io-wall-ok clock timers
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { createSeededCreateId } from '@pkgs/uuid-shared-ts/seeded-create-id';
import { createRuntime } from './create-runtime';
import { createNetwork } from './network';
import type { Network, NetworkFaults } from './network-state';
import { RELIABLE_NETWORK } from './network-state';
import { createWallScheduler } from './real-time-scheduler';
import { createRngInternal } from './rng';
import type {
  Capability,
  Endpoint,
  Ports,
  RealTimeRuntimeOptions,
  Runtime,
  Session,
} from './runtime-types';
import { CapabilityError } from './runtime-types';
import type { Scheduler } from './scheduler-api';
import { createTimers } from './timers';
import { NOOP_TRACE_RECORDER } from './trace';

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

function noopNetwork(): Network {
  return {
    register() {},
    unregister() {},
    send() {},
    partition() {
      throw new CapabilityError('partition');
    },
    heal() {
      throw new CapabilityError('partition');
    },
    healAll() {
      throw new CapabilityError('partition');
    },
    isPartitioned: () => false,
    hold() {},
    release() {},
    releaseAll() {},
    isHeld: () => false,
    held: () => [],
    faults: () => RELIABLE_NETWORK,
    setFaults() {},
    clearFaults() {},
    inFlight: () => 0,
    partitions: () => [],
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

type RealTimeWorld = {
  readonly scheduler: Scheduler;
  readonly timers: Timers;
  readonly network: Network;
  readonly caps: ReadonlySet<Capability>;
  readonly waitForIdleOverride: RealTimeRuntimeOptions['waitForIdle'];
  readonly forks: Map<string, Session<Ports>>;
  readonly disposeHooks: (() => void | Promise<void>)[];
  readonly lifecycle: { disposed: boolean };
};

function makeRealTimeSession(
  world: RealTimeWorld,
  name: string,
  rng: RngInternal
): Session<Ports> {
  const ports: Ports = {
    clock: world.scheduler.clock,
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
    trace: NOOP_TRACE_RECORDER,
    caps: world.caps,
    fork(childName) {
      const existing = world.forks.get(childName);
      if (existing !== undefined) return existing;
      const childRng = {
        ...rng.fork(childName),
        _seeded: rng._seeded.fork(childName),
      };
      const child = makeRealTimeSession(world, childName, childRng);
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
      world.scheduler.underlying.reset(0);
    },
  };
  return session;
}

async function openRealTimeSession(
  opts: RealTimeRuntimeOptions,
  caps: ReadonlySet<Capability>,
  faults: NetworkFaults,
  seed: number | bigint | string
): Promise<Session<Ports>> {
  const rootRng = createRngInternal(seed);
  const scheduler = createWallScheduler(
    opts.settleMs !== undefined ? { settleMs: opts.settleMs } : undefined
  );
  const timers = createTimers(scheduler.underlying);
  const network =
    opts.network === 'model'
      ? wrapNetworkCaps(
          createNetwork({
            scheduler: scheduler.underlying,
            rng: rootRng._seeded.fork('net'),
            faults,
          }),
          caps
        )
      : noopNetwork();
  return makeRealTimeSession(
    {
      scheduler,
      timers,
      network,
      caps,
      waitForIdleOverride: opts.waitForIdle,
      forks: new Map(),
      disposeHooks: [],
      lifecycle: { disposed: false },
    },
    'root',
    rootRng
  );
}

export function realTimeRuntime(opts: RealTimeRuntimeOptions): Runtime<Ports> {
  const caps = new Set<Capability>(
    opts.network === 'model' ? ['partition'] : []
  );
  const faults: NetworkFaults = opts.networkFaults ?? RELIABLE_NETWORK;
  return createRuntime({
    caps,
    open: (seed) => openRealTimeSession(opts, caps, faults, seed),
  });
}
