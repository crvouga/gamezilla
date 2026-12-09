import { originAvailabilityFor } from '@libs/app-root-client-ts/origin-availability-for-env';
import { hostLimit } from '@pkgs/gherkin-shared-ts/registry';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import type { UiOp } from '@pkgs/ui-testing-root-shared-ts/ui-op';
import { performUiOp } from '@pkgs/ui-testing-root-shared-ts/ui-op';
import { type ActorHarness, ensureActor, pollUntil } from './actor-ui';
import type { Harness } from './create-harness';
import type { ProductHarness, ProductSession } from './harness';
import { productExtra } from './harness';
import { deviceMemberIdOf } from './identity';
import { caps } from './observations';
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

function partitionFabric(s: ProductHarness, id: string): void {
  s.session.network.partition(HARNESS_PRIMARY_SERVER_ID, id);
  s.harness.partition(HARNESS_PRIMARY_SERVER_ID, id);
  s.harness.loadBalancer.requests.dropHeld(id);
}

function healFabric(s: RestoreHarness, id: string): void {
  s.session.network.heal(HARNESS_PRIMARY_SERVER_ID, id);
  s.harness.heal(HARNESS_PRIMARY_SERVER_ID, id);
}

export const partition = defineAction({
  name: 'partition',
  enabled: (s: ProductHarness) =>
    caps(s).includes('partition') || productExtra(s).ui.kind === 'bun-webview',
  act: async (s: ProductHarness, id: string) => {
    if (id === '') return;
    const isWebview = productExtra(s).ui.kind === 'bun-webview';
    if (id.endsWith(':events')) {
      if (!caps(s).includes('partition')) {
        throw hostLimit(
          'this browser host cannot partition only the realtime channel'
        );
      }
      partitionFabric(s, id);
      return;
    }
    if (isWebview) await ensureActor(s, id);
    const existing = s.actors.get(id);
    if (existing !== undefined) await existing.network.cut();
    if (
      caps(s).includes('partition') &&
      (existing === undefined || isWebview)
    ) {
      partitionFabric(s, id);
    }
    if (isWebview) await s.session.waitForIdle();
  },
});

type RestoreHarness = ActorHarness & {
  readonly session: ActorHarness['session'] & {
    readonly caps: ProductSession['caps'];
    readonly network: Pick<
      ProductSession['network'],
      'heal' | 'healAll' | 'partitions'
    >;
  };
  readonly harness: Pick<Harness, 'heal'> & {
    readonly client: (id: string) => Promise<object>;
  };
};

function isWebviewUi(session: {
  readonly ports?: { readonly ui?: { readonly kind?: string } };
}): boolean {
  return session.ports?.ui?.kind === 'bun-webview';
}

function restoreEnabled(s: RestoreHarness): boolean {
  return (
    (s.session.caps.has('partition') &&
      s.session.network.partitions().length > 0) ||
    isWebviewUi(s.session)
  );
}

export const restoreNetwork = defineAction({
  name: 'restoreNetwork',
  enabled: restoreEnabled,
  act: async (s: RestoreHarness) => {
    for (const actor of s.actors.values()) {
      if (actor.network?.isOffline()) await actor.network.restore();
    }
    if (s.session.caps.has('partition')) {
      s.session.network.healAll();
      s.harness.heal();
      for (const id of s.actors.keys()) await refreshOrigin(s, id);
    }
    if (isWebviewUi(s.session)) {
      await s.session.waitForIdle();
    }
  },
});

export const restoreActorConnection = defineAction({
  name: 'restoreActorConnection',
  enabled: restoreEnabled,
  act: async (s: RestoreHarness, id: string) => {
    const isWebview = isWebviewUi(s.session);
    if (id.endsWith(':events')) {
      if (!s.session.caps.has('partition')) {
        throw hostLimit(
          'this browser host cannot restore only the realtime channel'
        );
      }
      healFabric(s, id);
      await refreshOrigin(s, id);
      return;
    }
    if (isWebview) await ensureActor(s, id);
    const existing = s.actors.get(id);
    if (existing?.network !== undefined) await existing.network.restore();
    if (s.session.caps.has('partition')) {
      if (existing?.network === undefined || isWebview) healFabric(s, id);
      await refreshOrigin(s, id);
    }
    if (isWebview) await s.session.waitForIdle();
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

async function refreshOrigin(
  s: Pick<RestoreHarness, 'actors' | 'harness'>,
  id: string
): Promise<void> {
  if (!s.actors.has(id)) return;
  const env = await s.harness.client(id);
  await originAvailabilityFor(env).refresh();
}

const TIME_PASS_HOP_MS = 60 * 60 * 1000;
const TIME_PASS_SETTLE_MS = 2_000;
const TIME_PASS_MAX_HOPS = 100_000;

export type TimeHarness = {
  readonly session: Pick<
    ProductSession,
    'caps' | 'waitForIdle' | 'advanceTime'
  > & {
    readonly ports: {
      readonly clock: Pick<ProductSession['ports']['clock'], 'now'>;
    };
    readonly scheduler: {
      readonly underlying: Pick<
        ProductSession['scheduler']['underlying'],
        'sleep'
      >;
    };
  };
};

export async function sleepThroughTime(
  s: TimeHarness,
  ms: number
): Promise<void> {
  requireVirtualTime(s);
  await s.session.scheduler.underlying.sleep(ms);
}

export function requireVirtualTime(s: {
  readonly session: Pick<ProductSession, 'caps'>;
}): void {
  if (!s.session.caps.has('virtualTime'))
    throw hostLimit(
      'this host runs on the wall clock and cannot let time pass'
    );
}

export const letTimePass = defineAction({
  name: 'letTimePass',
  pool: false,
  act: async (s: TimeHarness, ms: number) => {
    requireVirtualTime(s);
    const end = s.session.ports.clock.now() + ms;
    await passTimeInHops(s, end);
    const left = end - s.session.ports.clock.now();
    if (left > 0) await s.session.advanceTime(left);
  },
});

async function passTimeInHops(s: TimeHarness, end: number): Promise<void> {
  for (let index = 0; index < TIME_PASS_MAX_HOPS; index++) {
    await s.session.waitForIdle();
    const left = end - s.session.ports.clock.now();
    if (left <= TIME_PASS_SETTLE_MS) return;
    const hop = Math.min(TIME_PASS_HOP_MS, left - TIME_PASS_SETTLE_MS);
    await sleepThroughTime(s, hop);
    await s.session.advanceTime(TIME_PASS_SETTLE_MS);
  }
  throw new RangeError(
    `letTimePass needs more than ${String(TIME_PASS_MAX_HOPS)} hops to reach its end`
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
