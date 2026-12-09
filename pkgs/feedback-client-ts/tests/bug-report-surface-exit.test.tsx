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

describe('a finished send closes the bug report and says so in a toast', () => {
  test('a sent bug report closes by itself; its toast outlives the surface and no done page shows', async () => {
    const device = await sendFromSurface('sent');
    // The surface is already closing; it never shows a page of its own.
    expect(device.controller.state().open).toBe(false);
    expect(modalRoot()).toHaveAttribute('data-ending-style');
    expect(queryTestId('bug-report-done')).toBeNull();
    expect(queryTestId('bug-report-form')).not.toBeNull();
    expect(queryTestId('bug-report-notice')?.textContent).toContain(
      'Thank you. The team has your bug report.'
    );
    expect(
      queryTestId('bug-report-notice')?.closest('[data-component="ToastStack"]')
    ).not.toBeNull();
    expect(
      queryTestId('bug-report-notice')?.getAttribute('data-tone')
    ).toBe('success');

    await finishExits();
    expect(modalRoot()).toBeNull();
    expect(queryTestId('bug-report-notice')).not.toBeNull();

    await device.controller.open();
    flush();
    expect(device.controller.state()).toMatchObject({
      open: true,
      phase: 'draft',
      notice: null,
    });
    expect(queryTestId('bug-report-form')).not.toBeNull();
  });

  test('a bug report kept for later closes the same way, with a neutral toast', async () => {
    await sendFromSurface('later');
    expect(modalRoot()).toHaveAttribute('data-ending-style');
    expect(queryTestId('bug-report-notice')?.textContent).toContain(
      'Your bug report is kept and will be sent later.'
    );
    expect(
      queryTestId('bug-report-notice')?.getAttribute('data-tone')
    ).toBe('info');

    await finishExits();
    expect(modalRoot()).toBeNull();
  });
});
