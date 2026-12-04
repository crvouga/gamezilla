import type {
  Deliver,
  EndpointId,
  FlowKey,
  Network,
  NetworkFaults,
} from '@pkgs/harness-root-shared-ts/network-state';
import { RELIABLE_NETWORK } from '@pkgs/harness-root-shared-ts/network-state';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';

type Random = ReturnType<Session['ports']['rng']['fork']>;
type SendOptions = Parameters<Network['send']>[3];

type Frame = {
  readonly from: EndpointId;
  readonly to: EndpointId;
  readonly payload: unknown;
  readonly at: number;
};
type Flow = {
  readonly frames: Frame[];
  pumping: boolean;
  lastAt: number;
  readonly deliver: () => Promise<void>;
};

export type OrderedNetworkTap = (
  from: EndpointId,
  to: EndpointId,
  payload: unknown
) => void;

export type OrderedNetwork = Network & {
  readonly queued: () => number;
};

type OrderedCore = {
  readonly tap: OrderedNetworkTap;
  readonly scheduler: Session['scheduler']['underlying'];
  readonly random: Random;
  readonly endpoints: Map<EndpointId, Deliver>;
  readonly partitioned: Set<string>;
  readonly held: Set<FlowKey>;
  readonly flows: Map<FlowKey, Flow>;
  readonly overrides: Map<FlowKey, Partial<NetworkFaults>>;
  defaults: NetworkFaults;
  delivering: number;
};

function edge(a: EndpointId, b: EndpointId): string {
  return a < b ? `${a}\0${b}` : `${b}\0${a}`;
}

function refuseUnorderedFaults(faults: Partial<NetworkFaults>): void {
  for (const name of [
    'dropProbability',
    'duplicateProbability',
    'reorderWindowMs',
    'partitionProbability',
    'healProbability',
  ] as const)
    if ((faults[name] ?? 0) !== 0)
      throw new Error(
        `an ordered connection cannot apply ${name}; interrupt the connection instead`
      );
}

function newOrderedCore(session: Session, tap: OrderedNetworkTap): OrderedCore {
  return {
    tap,
    scheduler: session.scheduler.underlying,
    random: session.ports.rng.fork('ordered-links'),
    endpoints: new Map(),
    partitioned: new Set(),
    held: new Set(),
    flows: new Map(),
    overrides: new Map(),
    defaults: RELIABLE_NETWORK,
    delivering: 0,
  };
}

function faultsOf(core: OrderedCore, key?: FlowKey): NetworkFaults {
  return {
    ...core.defaults,
    ...(key === undefined ? {} : core.overrides.get(key)),
  };
}

function delayOf(core: OrderedCore, key: FlowKey): number {
  const { latencyMeanMs, latencyJitterMs } = faultsOf(core, key);
  const jitter = Math.floor((core.random.next() * 2 - 1) * latencyJitterMs);
  return Math.max(0, latencyMeanMs + jitter);
}

function pump(core: OrderedCore, key: FlowKey, flow: Flow): void {
  const head = flow.frames[0];
  flow.pumping = head !== undefined && !core.held.has(key);
  if (!flow.pumping || head === undefined) return;
  core.scheduler.scheduleAt(
    Math.max(head.at, core.scheduler.clock.now()),
    () => flow.deliver(),
    'network.ordered'
  );
}

async function deliverHead(
  core: OrderedCore,
  key: FlowKey,
  flow: Flow
): Promise<void> {
  const frame = flow.frames.shift();
  if (frame === undefined) return;
  core.delivering += 1;
  try {
    const deliver = core.endpoints.get(frame.to);
    if (
      deliver !== undefined &&
      !core.partitioned.has(edge(frame.from, frame.to))
    )
      await deliver(frame.payload);
  } finally {
    core.delivering -= 1;
  }
  pump(core, key, flow);
}

function flowOf(core: OrderedCore, key: FlowKey): Flow {
  const existing = core.flows.get(key);
  if (existing !== undefined) return existing;
  const flow: Flow = {
    frames: [],
    pumping: false,
    lastAt: 0,
    deliver: () => deliverHead(core, key, flow),
  };
  core.flows.set(key, flow);
  return flow;
}

function dueFramesIn(flow: Flow, now: number): number {
  let count = 0;
  for (const frame of flow.frames) {
    if (frame.at > now) break;
    count += 1;
  }
  return count;
}

function dueCount(core: OrderedCore): number {
  const now = core.scheduler.clock.now();
  let count = core.delivering;
  for (const [key, flow] of core.flows)
    if (!core.held.has(key)) count += dueFramesIn(flow, now);
  return count;
}

function queuedCount(core: OrderedCore): number {
  let frames = 0;
  for (const flow of core.flows.values()) frames += flow.frames.length;
  return core.delivering + frames;
}

function release(core: OrderedCore, key: FlowKey): void {
  core.held.delete(key);
  const flow = core.flows.get(key);
  if (flow !== undefined && !flow.pumping) pump(core, key, flow);
}

type Envelope = {
  readonly from: EndpointId;
  readonly to: EndpointId;
  readonly payload: unknown;
};

function sendFrame(
  core: OrderedCore,
  { from, to, payload }: Envelope,
  opts: SendOptions
): void {
  core.tap(from, to, payload);
  if (core.partitioned.has(edge(from, to))) return;
  const key = opts?.key ?? edge(from, to);
  const flow = flowOf(core, key);
  const at = Math.max(
    core.scheduler.clock.now() + delayOf(core, key),
    flow.lastAt
  );
  flow.lastAt = at;
  flow.frames.push({ from, to, payload, at });
  if (!flow.pumping) pump(core, key, flow);
}

function setFaultsOf(
  core: OrderedCore,
  partial: Partial<NetworkFaults>,
  key: FlowKey | undefined
): void {
  refuseUnorderedFaults(partial);
  if (key === undefined) core.defaults = { ...core.defaults, ...partial };
  else core.overrides.set(key, { ...core.overrides.get(key), ...partial });
}

function partitionPair(pair: string): readonly [string, string] {
  const [a = '', b = ''] = pair.split('\0');
  return [a, b] as const;
}

export function orderedNetwork(
  session: Session,
  tap: OrderedNetworkTap = () => {}
): OrderedNetwork {
  const core = newOrderedCore(session, tap);
  return {
    register: (id, deliver) => {
      core.endpoints.set(id, deliver);
    },
    unregister: (id) => {
      core.endpoints.delete(id);
    },
    send: (from, to, payload, opts) =>
      sendFrame(core, { from, to, payload }, opts),
    partition: (a, b) => {
      core.partitioned.add(edge(a, b));
    },
    heal: (a, b) => {
      core.partitioned.delete(edge(a, b));
    },
    healAll: () => core.partitioned.clear(),
    isPartitioned: (a, b) => core.partitioned.has(edge(a, b)),
    hold: (key) => {
      core.held.add(key);
    },
    release: (key) => release(core, key),
    releaseAll: () => {
      for (const key of [...core.held]) release(core, key);
    },
    isHeld: (key) => core.held.has(key),
    held: () => [...core.held].sort(),
    faults: (key) => faultsOf(core, key),
    setFaults: (partial, key) => setFaultsOf(core, partial, key),
    clearFaults: (key) => {
      if (key === undefined) core.overrides.clear();
      else core.overrides.delete(key);
    },
    inFlight: () => dueCount(core),
    queued: () => queuedCount(core),
    partitions: () => [...core.partitioned].sort().map(partitionPair),
  };
}
