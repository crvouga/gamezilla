import { GAME_AUTOMATIONS } from '@libs/game-catalog-shared-ts/game-automations';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { runScopedCreateId } from '@libs/harness-ts/run-scope';
import { reconcileCheckpoint } from '@libs/synthetic-population-shared-ts/config';
import { fixtureWorkerRpc } from './fixture-worker-rpc';
import { duringWorkerWindow, workerNow } from './worker-clock';

const BEAT_MS = 5_000;
const CLAIM_BATCH = 32;

type Lease = { userId: string; workerId: string; generation: number };
type Worker = {
  readonly id: string;
  claiming: boolean;
  observing: boolean;
  running: Promise<void> | null;
  readonly held: Map<string, Lease>;
  readonly playing: Set<string>;
  readonly unreachable: Set<string>;
};
const workers = new WeakMap<ProductHarness, Worker>();

function games(): string[] {
  return GAME_AUTOMATIONS.map((game) => game.rules.id);
}

async function sendHeartbeat(s: ProductHarness, workerId: string) {
  const rpc = await fixtureWorkerRpc(s);
  const response = await rpc.heartbeat.$post({
    json: {
      workerId,
      version: 'spec',
      capacity: 1,
      draining: false,
      memoryBytes: 1000,
      cpuMilliseconds: 0,
      leaseFailures: 0,
      games: games(),
    },
  });
  if (!response.ok)
    throw new Error(`The worker heartbeat was refused (${response.status})`);
}

export async function deployedWorkerHeartbeat(
  s: ProductHarness,
  workerId = workerOf(s).id
) {
  await sendHeartbeat(s, workerId);
}

async function claimWith(
  s: ProductHarness,
  worker: Worker,
  most: number
): Promise<void> {
  const rpc = await fixtureWorkerRpc(s);
  for (let claimed = 0; claimed < most; claimed += 1) {
    const replica = runScopedCreateId(s)();
    await sendHeartbeat(s, replica);
    const response = await rpc.claim.$post({
      json: {
        workerId: replica,
        games: games(),
        unreachable: [...worker.unreachable],
      },
    });
    const { assignment } = await response.json();
    if (assignment === null) return;
    const { userId, workerId, generation } = assignment.lease;
    worker.held.set(userId, { userId, workerId, generation });
  }
}

export async function claimSyntheticUsers(
  s: ProductHarness,
  most = CLAIM_BATCH
) {
  await claimWith(s, workerOf(s), most);
}

export async function releaseHeldSyntheticUsers(s: ProductHarness) {
  const worker = workerOf(s);
  const rpc = await fixtureWorkerRpc(s);
  for (const [userId, lease] of worker.held) {
    await rpc.release.$post({ json: lease });
    worker.held.delete(userId);
  }
}

async function beat(s: ProductHarness, worker: Worker) {
  await sendHeartbeat(s, worker.id);
  const rpc = await fixtureWorkerRpc(s);
  for (const [userId, lease] of worker.held) {
    await sendHeartbeat(s, lease.workerId);
    const response = await rpc.renew.$post({ json: lease });
    if (response.status !== 200) {
      worker.held.delete(userId);
      continue;
    }
    const { renewal } = await response.json();
    if (!renewal.draining || worker.playing.has(userId)) continue;
    await rpc.release.$post({ json: lease });
    worker.held.delete(userId);
  }
  if (worker.claiming) await claimWith(s, worker, CLAIM_BATCH);
}
function workerOf(s: ProductHarness): Worker {
  const known = workers.get(s);
  if (known !== undefined) return known;
  const worker: Worker = {
    id: runScopedCreateId(s)(),
    claiming: false,
    observing: false,
    running: null,
    held: new Map(),
    playing: new Set(),
    unreachable: new Set(),
  };
  workers.set(s, worker);
  const timers = s.harness.server.timers;
  const interval = timers.setInterval(() => {
    if (worker.running !== null || worker.observing) return;
    worker.running = beat(s, worker)
      .catch(() => undefined)
      .finally(() => {
        worker.running = null;
      });
  }, BEAT_MS);
  const dispose = s.runtime.disposeResources.bind(s.runtime);
  s.runtime.disposeResources = async () => {
    timers.clearInterval(interval);
    await dispose();
  };
  return worker;
}

export async function observeWorkerBeats(
  s: ProductHarness,
  durationMs: number,
  observe: () => Promise<void>
): Promise<void> {
  const worker = workerOf(s);
  worker.observing = true;
  try {
    await worker.running;
    await duringWorkerWindow(s.harness.clock, async (clock) => {
      const end = clock.now() + durationMs;
      const windowSteps = Math.ceil(durationMs / BEAT_MS);
      await observe();
      for (
        let index = 0;
        index < windowSteps && clock.now() < end;
        index += 1
      ) {
        const step = Math.min(BEAT_MS, end - clock.now());
        clock.advance(step);
        if (step === BEAT_MS) await beat(s, worker);
        await observe();
      }
    });
  } finally {
    worker.observing = false;
  }
}

export function runDeployedWorker(s: ProductHarness, claiming: boolean): void {
  workerOf(s).claiming ||= claiming;
}

async function report(
  s: ProductHarness,
  lease: Lease,
  activity: 'playing' | 'browsing'
) {
  const rpc = await fixtureWorkerRpc(s);
  await rpc.checkpoint.$post({
    json: {
      ...lease,
      checkpoint: {
        ...reconcileCheckpoint(null, workerNow(s.harness.clock), lease.userId),
        activity,
      },
      version: 'spec',
      action: null,
      error: null,
    },
  });
}

export async function setHeldPlaying(
  s: ProductHarness,
  userId: string,
  playing: boolean
): Promise<void> {
  const worker = workerOf(s);
  const lease = worker.held.get(userId);
  if (lease === undefined)
    throw new Error('That Synthetic User is not online now');
  if (playing) worker.playing.add(userId);
  else worker.playing.delete(userId);
  await report(s, lease, playing ? 'playing' : 'browsing');
}

export function heldPlaying(s: ProductHarness, userId: string): boolean {
  return workerOf(s).playing.has(userId);
}

export function setDeviceConnected(
  s: ProductHarness,
  userId: string,
  connected: boolean
): void {
  if (connected) workerOf(s).unreachable.delete(userId);
  else workerOf(s).unreachable.add(userId);
}
