import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from 'bun:test';
import { flush } from 'solid-js';
import { renderBugReportSurface } from '../src/bug-report-surface';
import type { SendOutcome } from '../src/sender';
import { createDevice } from './support';

type Exit = { finish: () => void };

const exits: { pending: Exit[] } = { pending: [] };
const cleanups: (() => void)[] = [];

const noop = (): void => {};

function fakeExit(): Animation {
  let settle: (animation: Animation) => void = noop;
  const finished = new Promise<Animation>((resolve) => {
    settle = resolve;
  });
  const animation: Animation = {
    currentTime: null,
    effect: {
      getComputedTiming: () => ({ endTime: 150 }),
      getTiming: () => ({}),
      updateTiming: noop,
    },
    finished,
    id: '',
    oncancel: null,
    onfinish: null,
    onremove: null,
    overallProgress: null,
    pending: false,
    playState: 'running',
    playbackRate: 1,
    ready: finished,
    replaceState: 'active',
    startTime: null,
    timeline: null,
    cancel: noop,
    commitStyles: noop,
    finish: noop,
    pause: noop,
    persist: noop,
    play: noop,
    reverse: noop,
    updatePlaybackRate: noop,
    addEventListener: noop,
    removeEventListener: noop,
    dispatchEvent: () => false,
  };
  exits.pending.push({ finish: () => settle(animation) });
  return animation;
}

async function finishExits(): Promise<void> {
  const finishing = exits.pending;
  exits.pending = [];
  for (const exit of finishing) exit.finish();
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

async function sendFromSurface(answer: SendOutcome = 'sent') {
  const device = createDevice();
  device.answer = answer;
  const host = document.createElement('div');
  document.body.append(host);
  const unmount = renderBugReportSurface(host, device.controller, {
    clock: device.clock,
    timers: device.timers,
  });
  cleanups.push(() => {
    unmount();
    device.controller.dispose();
    host.remove();
  });
  await device.controller.ready;
  await device.controller.open();
  flush();
  device.controller.describe('The board froze');
  await device.controller.send();
  flush();
  return device;
}

function queryTestId(testId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
}

function clickTestId(testId: string): void {
  const control = queryTestId(testId);
  if (!control) throw new Error(`Expected ${testId} to be rendered`);
  control.click();
  flush();
}

function modalRoot(): Element | null {
  return document.querySelector('[data-component="ModalRoot"]');
}

beforeEach(() => {
  exits.pending = [];
  spyOn(HTMLElement.prototype, 'getAnimations').mockImplementation(function (
    this: HTMLElement
  ) {
    return this.hasAttribute('data-ending-style') ? [fakeExit()] : [];
  });
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  mock.restore();
  document.body.innerHTML = '';
});

describe('closing the bug report from the done state', () => {
  test('keeps showing the success state during the close animation instead of flashing the form', async () => {
    const device = await sendFromSurface('sent');
    expect(queryTestId('bug-report-done')).not.toBeNull();
    expect(queryTestId('bug-report-form')).toBeNull();

    clickTestId('bug-report-done-close');
    expect(modalRoot()).toHaveAttribute('data-ending-style');
    expect(modalRoot()).toHaveAttribute('inert');
    expect(queryTestId('bug-report-done')).not.toBeNull();
    expect(queryTestId('bug-report-notice')?.textContent).toContain(
      'Thank you. The team has your bug report.'
    );
    expect(queryTestId('bug-report-form')).toBeNull();

    await finishExits();
    expect(modalRoot()).toBeNull();

    await device.controller.open();
    flush();
    expect(device.controller.state()).toMatchObject({
      open: true,
      phase: 'draft',
      notice: null,
    });
    expect(queryTestId('bug-report-form')).not.toBeNull();
    expect(queryTestId('bug-report-done')).toBeNull();
  });

  test('keeps showing the kept-for-later notice when dismissed via the header close button', async () => {
    await sendFromSurface('later');
    clickTestId('bug-report-close');
    expect(modalRoot()).toHaveAttribute('data-ending-style');
    expect(queryTestId('bug-report-done')).not.toBeNull();
    expect(queryTestId('bug-report-notice')?.textContent).toContain(
      'Your bug report is kept and will be sent later.'
    );
    expect(queryTestId('bug-report-form')).toBeNull();

    await finishExits();
    expect(modalRoot()).toBeNull();
  });
});
