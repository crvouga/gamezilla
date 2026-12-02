import { originAvailabilityFor } from '@libs/app-root-client-ts/origin-availability-for-env';
import { hostLimit } from '@pkgs/gherkin-shared-ts/registry';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import type { UiOp } from '@pkgs/ui-testing-root-shared-ts/ui-op';
import { performUiOp } from '@pkgs/ui-testing-root-shared-ts/ui-op';
import { ensureActor, pollUntil } from './actor-ui';
import type { ProductHarness } from './harness';
import { productExtra } from './harness';
import { deviceMemberIdOf } from './identity';
import { caps, partitioned } from './observations';
import { chooseOfflineCommand } from './offline-gestures';
import { HARNESS_PRIMARY_SERVER_ID } from './server-nodes';

export const spawnActor = defineAction({
  name: 'spawnActor',
  act: async (s: ProductHarness, id: string) => {
    if (id === '') return;
    await ensureActor(s, id);
  },
});

export const resetActor = defineAction({
  name: 'resetActor',
  pool: false,
  act: async (s: ProductHarness, id: string) => {
    await s.runtime.resetActor(id);
  },
});

export const restartApp = defineAction({
  name: 'restartApp',
  pool: false,
  act: async (s: ProductHarness, id: string) => {
    await s.runtime.restartActor(id);
    await ensureActor(s, id);
  },
});

export const damageDeviceData = defineAction({
  name: 'damageDeviceData',
  pool: false,
  act: async (s: ProductHarness, id: string) => {
    await s.runtime.damageDeviceData(id);
  },
});

export const partition = defineAction({
  name: 'partition',
  enabled: (s: ProductHarness) =>
    caps(s).includes('partition') || productExtra(s).ui.kind === 'bun-webview',
  act: async (s: ProductHarness, id: string) => {
    if (id === '') return;
    if (!caps(s).includes('partition')) {
      await chooseOfflineCommand(s, id.replace(/:events$/, ''), true);
      return;
    }
    s.session.network.partition(HARNESS_PRIMARY_SERVER_ID, id);
    s.harness.partition(HARNESS_PRIMARY_SERVER_ID, id);
  },
});

export const restoreNetwork = defineAction({
  name: 'restoreNetwork',
  enabled: (s: ProductHarness) =>
    (caps(s).includes('partition') && partitioned(s).length > 0) ||
    productExtra(s).ui.kind === 'bun-webview',
  act: async (s: ProductHarness) => {
    if (!caps(s).includes('partition')) {
      for (const id of s.actors.keys())
        await chooseOfflineCommand(s, id, false);
      return;
    }
    await healAllConnections(s);
  },
});

export const restoreActorConnection = defineAction({
  name: 'restoreActorConnection',
  enabled: (s: ProductHarness) =>
    (caps(s).includes('partition') && partitioned(s).length > 0) ||
    productExtra(s).ui.kind === 'bun-webview',
  act: async (s: ProductHarness, id: string) => {
    if (!caps(s).includes('partition')) {
      await chooseOfflineCommand(s, id.replace(/:events$/, ''), false);
      return;
    }
    await healActorConnection(s, id);
  },
});

export const refreshActorConnection = defineAction({
  name: 'refreshActorConnection',
  pool: false,
  act: refreshOrigin,
});

export const refreshActorQueries = defineAction({
  name: 'refreshActorQueries',
  pool: false,
  act: async (s: ProductHarness, id: string) => {
    if (!s.actors.has(id)) return;
    const client = await s.harness.spawnClient(id);
    const identity = await deviceMemberIdOf(s, id);
    if (identity === null) return;
    const engine = client.syncEnginePool.peekReady(
      client.env.resolveDatabaseName({ userId: identity })
    );
    if (engine === null) return;
    let drained = false;
    void engine.refreshQueries().then(() => {
      drained = true;
    });
    await pollUntil(s, () => Promise.resolve(drained ? true : null), {
      maxMs: 5000,
      stepMs: 1,
      description: 'the changed connection at query transport',
    });
  },
});

// Healing a modelled partition touches only the network, the server fabric and
// each device's view of its origin.
type ConnectionHost = {
  readonly actors: ReadonlyMap<string, unknown>;
  readonly harness: {
    readonly client: (id: string) => Promise<object>;
    readonly heal: (a?: string, b?: string) => void;
  };
  readonly session: {
    readonly network: {
      readonly heal: (a: string, b: string) => void;
      readonly healAll: () => void;
    };
  };
};

export async function healActorConnection(
  s: ConnectionHost,
  id: string
): Promise<void> {
  s.session.network.heal(HARNESS_PRIMARY_SERVER_ID, id);
  s.harness.heal(HARNESS_PRIMARY_SERVER_ID, id);
  await refreshOrigin(s, id);
}

export async function healAllConnections(s: ConnectionHost): Promise<void> {
  s.session.network.healAll();
  s.harness.heal();
  for (const id of s.actors.keys()) await refreshOrigin(s, id);
}

async function refreshOrigin(s: ConnectionHost, id: string): Promise<void> {
  if (!s.actors.has(id)) return;
  const env = await s.harness.client(id);
  await originAvailabilityFor(env).refresh();
}

const TIME_PASS_HOP_MS = 60 * 60 * 1000;
const TIME_PASS_SETTLE_MS = 2_000;
const TIME_PASS_MAX_HOPS = 1_000_000;

type VirtualTimeHost = {
  readonly session: { readonly caps: ReadonlySet<string> };
};

type TimeHost = {
  readonly session: VirtualTimeHost['session'] & {
    readonly ports: { readonly clock: { readonly now: () => number } };
    readonly scheduler: {
      readonly underlying: {
        readonly sleep: (ms: number) => Promise<void>;
      };
    };
    readonly advanceTime: (ms: number) => Promise<void>;
    readonly waitForIdle: () => Promise<void>;
  };
};

export async function sleepThroughTime(s: TimeHost, ms: number): Promise<void> {
  requireVirtualTime(s);
  await s.session.scheduler.underlying.sleep(ms);
}

export function requireVirtualTime(s: VirtualTimeHost): void {
  if (!s.session.caps.has('virtualTime'))
    throw hostLimit(
      'this host runs on the wall clock and cannot let time pass'
    );
}

export async function letTimePassOn(s: TimeHost, ms: number): Promise<void> {
  requireVirtualTime(s);
  const end = s.session.ports.clock.now() + ms;
  await passHops(s, end);
  const left = end - s.session.ports.clock.now();
  if (left > 0) await s.session.advanceTime(left);
}

export const letTimePass = defineAction({
  name: 'letTimePass',
  pool: false,
  act: (s: ProductHarness, ms: number) => letTimePassOn(s, ms),
});

async function passHops(s: TimeHost, end: number): Promise<void> {
  for (let hops = 0; hops < TIME_PASS_MAX_HOPS; hops++) {
    await s.session.waitForIdle();
    const left = end - s.session.ports.clock.now();
    if (left <= TIME_PASS_SETTLE_MS) return;
    const hop = Math.min(TIME_PASS_HOP_MS, left - TIME_PASS_SETTLE_MS);
    await sleepThroughTime(s, hop);
    await s.session.advanceTime(TIME_PASS_SETTLE_MS);
  }
  throw new Error(
    `letTimePass exceeded ${TIME_PASS_MAX_HOPS} hops before reaching its end`
  );
}

export const uiOp = defineAction({
  name: 'uiOp',
  pool: false,
  act: async (s: ProductHarness, op: UiOp) => {
    const handle = s.actors.get(op.actorId);
    if (handle === undefined) return;
    await performUiOp(handle.ui, op);
  },
});
