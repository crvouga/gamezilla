import type { Harness } from '@libs/harness-ts/create-harness';
import type { HarnessEmulator } from '@libs/harness-ts/emulators';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { productExtra } from '@libs/harness-ts/harness';
import { APP_SYSTEM } from '@libs/runtime-harness-ts/app-composition';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type {
  ProductHarnessEmulatorElement,
  ProductHarnessSession,
} from '@pkgs/harness-console-shared-ts/ports';
import { createProductHarnessLogBuffer } from '@pkgs/harness-console-shared-ts/product-harness-log-buffer';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { EmulatorGateway } from './emulator-gateway';
import { bestEffortFailures } from './product-harness-best-effort';
import {
  createBreathe,
  createHandBack,
} from './product-harness-breathing-fetch';
import { seedFriends } from './product-harness-friends-seed';
import type { BootProductHarnessOptions } from './product-harness-session';
import { buildProductHarnessSession } from './product-harness-session';

export type ProductHarnessBootEnv = {
  readonly clock: Clock;
  readonly timers: Timers;
  readonly snapshotStore: ObjectStore;
  readonly openEmulatorGateway?: (
    emulators: () => readonly HarnessEmulator[]
  ) => EmulatorGateway;
  readonly openNotifications?: (
    emulators: () => readonly HarnessEmulator[]
  ) => ProductHarnessEmulatorElement;
};

function startHarnessClockTick(
  harness: Harness,
  env: ProductHarnessBootEnv
): {
  readonly disposeTick: () => void;
  readonly getClockPaused: () => boolean;
  readonly setClockPaused: (paused: boolean) => void;
} {
  let clockPaused = false;
  let lastWall = env.clock.now();
  const recordFailure = bestEffortFailures(() => env.clock.now());
  const tickHandle = env.timers.setInterval(() => {
    if (clockPaused) {
      lastWall = env.clock.now();
      return;
    }
    const now = env.clock.now();
    const delta = now - lastWall;
    lastWall = now;
    if (delta > 0) {
      void harness.scheduler
        .runFor(delta)
        .catch((error: unknown) => recordFailure('harness clock tick', error));
    }
  }, 16);
  return {
    disposeTick: () => env.timers.clearInterval(tickHandle),
    getClockPaused: () => clockPaused,
    setClockPaused: (paused) => {
      clockPaused = paused;
    },
  };
}

async function pinHarness(s: Run<ProductHarness>): Promise<ProductHarness> {
  let pinned: ProductHarness | null = null;
  const capture = defineAction({
    name: 'bootProductHarness.pinHarness',
    act: (surface: ProductHarness) => {
      pinned = surface;
    },
  });
  await s.apply(capture);
  if (pinned === null) {
    throw new Error('bootProductHarness: surface pin did not run');
  }
  return pinned;
}

export async function bootProductHarnessSession(
  env: ProductHarnessBootEnv,
  opts?: BootProductHarnessOptions
): Promise<ProductHarnessSession> {
  const host: 'in-process' | 'bun-webview' = opts?.runtime ?? 'in-process';
  const run = await APP_SYSTEM.run({ seed: 1, runtime: host });
  const surface = await pinHarness(run);
  const extra = productExtra(surface);
  const harness = surface.harness;
  let httpListener: { stop(): Promise<void> } | null = null;
  let actorWebOrigin: string | undefined;
  if (extra.http.kind === 'localhost') {
    const { listenHarnessHttpServer } = await import(
      '@libs/harness-ts/localhost-http'
    );
    httpListener = await listenHarnessHttpServer(harness);
  }
  if (extra.ui.kind === 'bun-webview') {
    actorWebOrigin = extra.ui.webOrigin;
  }
  const clock = startHarnessClockTick(harness, env);
  const domainWake: { fire: (label: string) => void } = {
    fire() {},
  };
  const breathe = createBreathe(env.clock, createHandBack(env.timers));
  const gateway = env.openEmulatorGateway?.(() => harness.emulators());
  const openNotifications = env.openNotifications;
  const session = await buildProductHarnessSession({
    harness,
    balancerLogs: createProductHarnessLogBuffer(),
    pubsubLogs: createProductHarnessLogBuffer(),
    roomLogs: createProductHarnessLogBuffer(),
    snapshotStore: env.snapshotStore,
    emulatorDashboardUrl: (emulator) => gateway?.dashboardUrl(emulator) ?? null,
    ...(openNotifications === undefined
      ? {}
      : {
          openNotifications: () => openNotifications(() => harness.emulators()),
        }),
    disposeTick: () => {
      clock.disposeTick();
      gateway?.dispose();
      if (httpListener !== null) {
        void httpListener.stop();
      }
      void run[Symbol.asyncDispose]();
    },
    getClockPaused: clock.getClockPaused,
    setClockPaused: clock.setClockPaused,
    skipSnapshotLoad: opts?.skipSnapshotLoad === true,
    bindDomainWake: (fire) => {
      domainWake.fire = fire;
    },
    seedFreshWorld: () => seedFriends(harness, breathe),
    breathe,
    ...(actorWebOrigin !== undefined ? { actorWebOrigin } : {}),
  });
  return session;
}
