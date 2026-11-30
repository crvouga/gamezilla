import { Handles } from '@libs/test-ids-shared-ts/handles';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import type { Action, ActionDef } from '@pkgs/harness-root-shared-ts/effect';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { TimeoutError } from '@pkgs/ui-testing-root-shared-ts/timeout-error';

import { describeWhereabouts } from './actor-whereabouts';
import { expectShellShown, shellShown } from './driver-gestures';
import type { HarnessActor, ProductHarness } from './harness';
import { productExtra } from './harness';

const DEFAULT_STEP_MS = 100;
const ACTOR_READY_MAX_MS = 15_000;

export function scenarioAction<const A extends unknown[] = []>(
  def: ActionDef<ProductHarness, A>
): Action<ProductHarness, A> {
  return defineAction<ProductHarness, A>({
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
  s: ProductHarness,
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

async function waitForFirstShell(s: ProductHarness, handle: HarnessActor) {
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
  s: ProductHarness,
  actorId: string,
  initialPath?: string
): Promise<void> {
  if (s.actors.has(actorId)) return;
  const handle = await s.runtime.launchActor(actorId, initialPath);
  await s.session.waitForIdle();
  await waitForFirstShell(s, handle);
  if (productExtra(s).ui.kind === 'bun-webview') {
    if ((await handle.currentPath()) === '/')
      await handle.ui.get(Handles.spacesListReady).expect.visible({
        timeoutMs: ACTOR_READY_MAX_MS,
      });
    await waitForWallChromeSettled(s, handle.ui);
  }
  s.actors.set(actorId, handle);
}

export async function waitForActorRestart(
  s: ProductHarness,
  handle: HarnessActor
): Promise<number> {
  if (productExtra(s).ui.kind !== 'bun-webview') return 0;
  const clock = s.session.scheduler.clock;
  const start = clock.now();
  await waitForFirstShell(s, handle);
  await waitForWallChromeSettled(s, handle.ui);
  return clock.now() - start;
}

export async function actorUi(
  s: ProductHarness,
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
  s: ProductHarness,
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

export async function pollUntil<T>(
  s: ProductHarness,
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
  for (;;) {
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
}
