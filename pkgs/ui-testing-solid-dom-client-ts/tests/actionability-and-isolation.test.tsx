import { afterEach, expect, test } from 'bun:test';
import type { MultiAppSolidDomSession } from '@pkgs/ui-testing-solid-dom-client-ts/multi-app-solid-dom-session';
import { createMultiAppSolidDomSession } from '@pkgs/ui-testing-solid-dom-client-ts/multi-app-solid-dom-session';
import { createSolidDomDriver } from '@pkgs/ui-testing-solid-dom-client-ts/solid-dom-driver';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { createDemoClock } from './demo-app';

const openSessions: MultiAppSolidDomSession[] = [];

afterEach(() => {
  for (const session of openSessions.splice(0)) session.dispose();
});

async function captureRejection(work: Promise<unknown>): Promise<string> {
  try {
    await work;
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function ActionabilityFixture(props: {
  readonly clicked: string[];
  readonly showModal: () => boolean;
}): JSX.Element {
  return (
    <div>
      <button
        type="button"
        data-testid="btn-disabled"
        disabled
        onClick={() => props.clicked.push('disabled')}
      >
        Disabled
      </button>
      <button
        type="button"
        data-testid="btn-aria-disabled"
        aria-disabled="true"
        onClick={() => props.clicked.push('aria-disabled')}
      >
        Aria Disabled
      </button>
      <button
        type="button"
        data-testid="btn-pe-none"
        class="pointer-events-none"
        onClick={() => props.clicked.push('pe-none')}
      >
        No Pointer
      </button>
      <button
        type="button"
        data-testid="btn-underlay"
        onClick={() => props.clicked.push('underlay')}
      >
        Underlay
      </button>
      <Show when={props.showModal()}>
        <div data-component="SurfaceStackHost" style={{ 'z-index': 10000 }}>
          <div data-component="SurfaceStackLayer" style={{ 'z-index': 1 }}>
            <div data-component="ModalScrim" aria-hidden="true" />
            <button
              type="button"
              data-testid="btn-in-modal"
              onClick={() => props.clicked.push('in-modal')}
            >
              In Modal
            </button>
          </div>
        </div>
      </Show>
    </div>
  );
}

test('SolidDomDriver rejects disabled, pointer-events-none, and ModalScrim-occluded taps while allowing aria-disabled and modal content', async () => {
  const harness = createDemoClock();
  const clicked: string[] = [];
  const [showModal, setShowModal] = createSignal(false);
  const driver = createSolidDomDriver({
    clock: harness.clock,
    pump: harness.pump,
    harness: {
      createRoot: () => () => (
        <ActionabilityFixture clicked={clicked} showModal={showModal} />
      ),
    },
  });
  await driver.launch();
  try {
    expect(await captureRejection(driver.get('btn-disabled').tap())).toMatch(
      /disabled/i
    );
    expect(await captureRejection(driver.get('btn-pe-none').tap())).toMatch(
      /pointer-events/i
    );
    await driver.get('btn-aria-disabled').tap();
    expect(clicked).toEqual(['aria-disabled']);

    setShowModal(true);
    await driver.get('btn-in-modal').expect.visible();
    expect(await captureRejection(driver.get('btn-underlay').tap())).toMatch(
      /occluded/i
    );
    await driver.get('btn-in-modal').tap();
    expect(clicked).toEqual(['aria-disabled', 'in-modal']);
  } finally {
    await driver.close();
  }
});

test('SolidDomDriver Tab skips hidden, inert, and disabled controls and selectFile provides a FileList with item()', async () => {
  const harness = createDemoClock();
  const selectedNames: string[] = [];
  const driver = createSolidDomDriver({
    clock: harness.clock,
    pump: harness.pump,
    harness: {
      createRoot: () => () => (
        <div>
          <button type="button" data-testid="first">
            First
          </button>
          <div hidden>
            <button type="button" data-testid="hidden-btn">
              Hidden
            </button>
          </div>
          <div inert>
            <button type="button" data-testid="inert-btn">
              Inert
            </button>
          </div>
          <button type="button" data-testid="disabled-btn" disabled>
            Disabled
          </button>
          <button type="button" data-testid="second">
            Second
          </button>
          <input
            type="file"
            data-testid="picker"
            onChange={(e) => {
              const first = e.currentTarget.files?.item(0);
              if (first !== null && first !== undefined) {
                selectedNames.push(first.name);
              }
            }}
          />
        </div>
      ),
    },
  });
  await driver.launch();
  try {
    await driver.get('first').key('tab');
    expect((await driver.activeFocus())?.testId).toBe('second');

    await driver.get('picker').selectFile({
      name: 'board.pgn',
      bytes: Array.from(new TextEncoder().encode('1. e4 e5')),
    });
    expect(selectedNames).toEqual(['board.pgn']);
  } finally {
    await driver.close();
  }
});

test('MultiAppSolidDomSession restores per-actor focus, title, viewport, and fires focus after attach and blur on clearFocus', () => {
  const events: string[] = [];
  let activeDuringFocus: string | undefined;
  const session = createMultiAppSolidDomSession({
    onActorFocus: (id) => {
      activeDuringFocus = session.activeActorId();
      events.push(`focus:${id}`);
    },
    onActorBlur: (id) => events.push(`blur:${id}`),
  });
  openSessions.push(session);

  session.setActorViewport('alice', { width: 390, height: 844 });
  session.setActorViewport('bob', { width: 1280, height: 800 });

  const alice = session.mountActor('alice', () => (
    <input data-testid="alice-input" />
  ));
  expect(activeDuringFocus).toBe('alice');
  expect(window.innerWidth).toBe(390);
  document.title = 'Alice Screen';
  const aliceInput = document.querySelector('[data-testid="alice-input"]');
  if (aliceInput instanceof HTMLElement) aliceInput.focus();
  expect(document.activeElement).toBe(aliceInput);

  session.mountActor('bob', () => <input data-testid="bob-input" />);
  expect(activeDuringFocus).toBe('bob');
  expect(window.innerWidth).toBe(1280);
  expect(document.title).toBe('');
  document.title = 'Bob Screen';

  void alice.activate();
  expect(window.innerWidth).toBe(390);
  expect(document.title).toBe('Alice Screen');
  expect(document.activeElement).toBe(aliceInput);

  session.clearFocus();
  expect(events).toEqual([
    'focus:alice',
    'blur:alice',
    'focus:bob',
    'blur:bob',
    'focus:alice',
    'blur:alice',
  ]);
});
