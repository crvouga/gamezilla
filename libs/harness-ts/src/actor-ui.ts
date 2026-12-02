import { Handles } from '@libs/test-ids-shared-ts/handles';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import type { Action, ActionDef } from '@pkgs/harness-root-shared-ts/effect';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { TimeoutError } from '@pkgs/ui-testing-root-shared-ts/timeout-error';

import { describeWhereabouts } from './actor-whereabouts';
import type { BrowserNavigation } from './browser-navigation';
import { expectShellShown, shellShown } from './driver-gestures';
import type { HarnessActor, ProductHarness } from './harness';
import type { ProductExtra } from './ports';

const DEFAULT_STEP_MS = 100;
const ACTOR_READY_MAX_MS = 15_000;

export function scenarioAction<
  const A extends unknown[] = [],
  S = ProductHarness,
>(def: ActionDef<S, A>): Action<S, A> {
  return defineAction<S, A>({
    ...def,
    pool: false,
  });
}

const WALL_SETTLED_PROBES = 5;

async function chromeSettled(ui: Driver): Promise<boolean> {
  return (
    (await shellShown(ui)) && !(await ui.get(Handles.bootLoading).isVisible())
  );
}

async function waitForWallChromeSettled(
  s: PollHarness,
  ui: Driver
): Promise<void> {
  let settled = 0;
  await pollUntil(
    s,
    async () => {
      settled = (await chromeSettled(ui)) ? settled + 1 : 0;
      return settled >= WALL_SETTLED_PROBES ? true : null;
    },
    { maxMs: ACTOR_READY_MAX_MS, description: 'actor chrome to settle' }
  );
}

async function waitForFirstShell(s: ActorHarness, handle: ActorHandle) {
  try {
    await expectShellShown(handle.ui, ACTOR_READY_MAX_MS);
  } catch (cause) {
    if (!(cause instanceof TimeoutError) || !handle.browser) throw cause;
    const place = await describeWhereabouts({
      browser: handle.browser,
      appOrigin: null,
      html: () => handle.ui.snapshotHtml(),
      timers: s.session.ports.timers,
    });
    throw new TimeoutError(
      `${cause.message}; ${handle.id} at ${place}`,
      ACTOR_READY_MAX_MS,
      { cause }
    );
  }
}

export async function ensureActor(
  s: ActorHarness,
  actorId: string,
  initialPath?: string
): Promise<void> {
  if (s.actors.has(actorId)) return;
  const handle = await s.runtime.launchActor(actorId, initialPath);
  await s.session.waitForIdle();
  await waitForFirstShell(s, handle);
  if (s.session.ports.ui.kind === 'bun-webview') {
    if ((await handle.currentPath()) === '/')
      await handle.ui.get(Handles.spacesListReady).expect.visible({
        timeoutMs: ACTOR_READY_MAX_MS,
      });
    await waitForWallChromeSettled(s, handle.ui);
  }
  s.actors.set(actorId, handle);
}

export async function waitForActorRestart(
  s: ActorHarness,
  handle: ActorHandle
): Promise<number> {
  if (s.session.ports.ui.kind !== 'bun-webview') return 0;
  const clock = s.session.scheduler.clock;
  const start = clock.now();
  await waitForFirstShell(s, handle);
  await waitForWallChromeSettled(s, handle.ui);
  return clock.now() - start;
}

export async function actorUi(
  s: ActorHarness,
  actorId: string
): Promise<Driver> {
  await ensureActor(s, actorId);
  const handle = s.actors.get(actorId);
  if (handle === undefined) {
    throw new Error(`actor ${actorId} missing`);
  }
  return handle.ui;
}

export type PollUntilOptions = {
  readonly maxMs: number;
  readonly stepMs?: number;
  readonly description: string | (() => Promise<string>);
  readonly actor?: string;
};

async function pollTimeout(
  s: PollHarness,
  opts: PollUntilOptions
): Promise<Error> {
  const description =
    typeof opts.description === 'string'
      ? opts.description
      : await opts.description();
  const prefix = `Timed out after ${String(opts.maxMs)}ms waiting for ${description}`;
  const actor = opts.actor === undefined ? undefined : s.actors.get(opts.actor);
  if (actor === undefined) return new Error(prefix);
  const place = await describeWhereabouts({
    browser: actor.browser,
    appOrigin: null,
    html: () => actor.ui.snapshotHtml(),
    ...(!s.session.scheduler.virtual && { timers: s.session.ports.timers }),
  });
  return new Error(`${prefix} at ${place}`);
}

const MAX_POLL_STEPS = 1_000_000;

export type ActorHandle = Pick<HarnessActor, 'id' | 'ui' | 'currentPath'> & {
  readonly browser?: BrowserNavigation;
};

// The slice of a product harness that polling reads: the actors it has
// launched and the session's clock, scheduler and idle wait.
export type PollHarness = {
  readonly actors: ReadonlyMap<string, Pick<ActorHandle, 'browser' | 'ui'>>;
  readonly session: {
    readonly scheduler: Pick<
      Session['scheduler'],
      'virtual' | 'clock' | 'starvedAdvances'
    >;
    readonly ports: Pick<Session['ports'], 'timers'>;
    readonly advanceTime: Session['advanceTime'];
    readonly waitForIdle: Session['waitForIdle'];
  };
};

export type ActorHarness = {
  readonly actors: Map<string, ActorHandle>;
  readonly runtime: {
    readonly launchActor: (
      id: string,
      initialPath?: string
    ) => Promise<ActorHandle>;
  };
  readonly session: PollHarness['session'] & {
    readonly ports: PollHarness['session']['ports'] & Pick<ProductExtra, 'ui'>;
  };
};

export async function pollUntil<T>(
  s: PollHarness,
  probe: (remainingMs: () => number) => Promise<T | null>,
  opts: PollUntilOptions
): Promise<T> {
  const stepMs = opts.stepMs ?? DEFAULT_STEP_MS;
  const scheduler = s.session.scheduler;
  const wallStart = scheduler.virtual ? null : scheduler.clock.now();
  let waited = 0;
  let granted = 0;
  const remainingMs = () =>
    Math.max(
      0,
      opts.maxMs -
        (wallStart === null ? waited : scheduler.clock.now() - wallStart)
    );
  for (let step = 0; step < MAX_POLL_STEPS; step++) {
    const found = await probe(remainingMs);
    if (found !== null) return found;
    if (remainingMs() === 0) {
      throw await pollTimeout(s, opts);
    }
    const starvedBefore = s.session.scheduler.starvedAdvances();
    await s.session.advanceTime(stepMs);
    await s.session.waitForIdle();
    if (
      s.session.scheduler.starvedAdvances() > starvedBefore &&
      granted < opts.maxMs
    ) {
      granted += stepMs;
      continue;
    }
    waited += stepMs;
  }
  throw await pollTimeout(s, opts);
}
