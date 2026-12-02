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
    s.harness.loadBalancer.requests.dropHeld(id);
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
    s.session.network.healAll();
    s.harness.heal();
    for (const id of s.actors.keys()) await refreshOrigin(s, id);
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
    s.session.network.heal(HARNESS_PRIMARY_SERVER_ID, id);
    s.harness.heal(HARNESS_PRIMARY_SERVER_ID, id);
    await refreshOrigin(s, id);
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

async function refreshOrigin(s: ProductHarness, id: string): Promise<void> {
  if (!s.actors.has(id)) return;
  const env = await s.harness.client(id);
  await originAvailabilityFor(env).refresh();
}

const TIME_PASS_HOP_MS = 60 * 60 * 1000;
const TIME_PASS_SETTLE_MS = 2_000;

export async function sleepThroughTime(
  s: ProductHarness,
  ms: number
): Promise<void> {
  requireVirtualTime(s);
  await s.session.scheduler.underlying.sleep(ms);
}

export function requireVirtualTime(s: Pick<ProductHarness, 'session'>): void {
  if (!s.session.caps.has('virtualTime'))
    throw hostLimit(
      'this host runs on the wall clock and cannot let time pass'
    );
}

export const letTimePass = defineAction({
  name: 'letTimePass',
  pool: false,
  act: async (s: ProductHarness, ms: number) => {
    requireVirtualTime(s);
    const end = s.session.ports.clock.now() + ms;
    for (;;) {
      await s.session.waitForIdle();
      const left = end - s.session.ports.clock.now();
      if (left <= TIME_PASS_SETTLE_MS) break;
      const hop = Math.min(TIME_PASS_HOP_MS, left - TIME_PASS_SETTLE_MS);
      await sleepThroughTime(s, hop);
      await s.session.advanceTime(TIME_PASS_SETTLE_MS);
    }
    const left = end - s.session.ports.clock.now();
    if (left > 0) await s.session.advanceTime(left);
  },
});

export const uiOp = defineAction({
  name: 'uiOp',
  pool: false,
  act: async (s: ProductHarness, op: UiOp) => {
    const handle = s.actors.get(op.actorId);
    if (handle === undefined) return;
    await performUiOp(handle.ui, op);
  },
});
