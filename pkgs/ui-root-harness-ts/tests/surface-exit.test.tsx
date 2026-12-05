import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from 'bun:test';
import { createHeldValue } from '@pkgs/game-ui-client-ts/held-value';
import { FadeSwitch } from '@pkgs/ui-root-client-ts/fade-switch';
import { ModalBackdrop } from '@pkgs/ui-root-client-ts/modal-backdrop';
import { ModalContent } from '@pkgs/ui-root-client-ts/modal-content';
import { ModalHeader } from '@pkgs/ui-root-client-ts/modal-parts';
import { ModalRoot } from '@pkgs/ui-root-client-ts/modal-root';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import { screen } from '@solidjs/testing-library';
import { createSignal, flush, Show } from 'solid-js';
import { renderUi } from './render';

type Exit = { finish: () => void };

const exits: { pending: Exit[] } = { pending: [] };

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

beforeEach(() => {
  exits.pending = [];
  spyOn(HTMLElement.prototype, 'getAnimations').mockImplementation(function (
    this: HTMLElement
  ) {
    return this.hasAttribute('data-ending-style') ? [fakeExit()] : [];
  });
});

afterEach(() => {
  mock.restore();
});

function Dialog(props: { visible: boolean }) {
  return (
    <ModalRoot visible={props.visible} onRequestClose={() => {}}>
      <ModalBackdrop onClick={() => {}}>
        <ModalContent>
          <ModalHeader title="Settings" />
        </ModalContent>
      </ModalBackdrop>
    </ModalRoot>
  );
}

function modalRoot(): Element | null {
  return document.querySelector('[data-component="ModalRoot"]');
}

describe('a closing surface plays its exit', () => {
  test('a dialog stays, inert, until its fade-out ends', async () => {
    const [open, setOpen] = createSignal(true);
    renderUi(() => (
      <SurfaceStackProvider>
        <Dialog visible={open()} />
      </SurfaceStackProvider>
    ));
    expect(modalRoot()).not.toBeNull();
    expect(modalRoot()).not.toHaveAttribute('data-ending-style');

    setOpen(false);
    flush();
    expect(modalRoot()).toHaveAttribute('data-ending-style');
    expect(modalRoot()).toHaveAttribute('inert');

    await finishExits();
    expect(modalRoot()).toBeNull();
  });

  test('a dialog opened for a selection fades out still showing it', async () => {
    const [removing, setRemoving] = createSignal<string | null>('Ada');
    renderUi(() => {
      const held = createHeldValue(removing);
      return (
        <SurfaceStackProvider>
          <Show when={held()} keyed>
            {(name) => (
              <ModalRoot
                visible={removing() !== null}
                onRequestClose={() => {}}
              >
                <ModalBackdrop onClick={() => {}}>
                  <ModalContent>
                    <ModalHeader title={`Remove ${name}?`} />
                  </ModalContent>
                </ModalBackdrop>
              </ModalRoot>
            )}
          </Show>
        </SurfaceStackProvider>
      );
    });
    setRemoving(null);
    flush();
    expect(modalRoot()).toHaveAttribute('data-ending-style');
    expect(screen.getByText('Remove Ada?')).toBeInTheDocument();

    await finishExits();
    expect(modalRoot()).toBeNull();
  });
});

describe('a closing surface plays its exit when reopened or alerting', () => {
  test('opening again while it leaves keeps the same dialog', async () => {
    const [open, setOpen] = createSignal(true);
    renderUi(() => (
      <SurfaceStackProvider>
        <Dialog visible={open()} />
      </SurfaceStackProvider>
    ));
    const first = modalRoot();
    setOpen(false);
    flush();
    setOpen(true);
    flush();
    expect(modalRoot()).toBe(first);
    expect(modalRoot()).not.toHaveAttribute('data-ending-style');
    expect(modalRoot()).not.toHaveAttribute('inert');

    await finishExits();
    expect(modalRoot()).toBe(first);
  });

  test('a clearing alert fades out still showing its words', async () => {
    const [away, setAway] = createSignal(true);
    renderUi(() => (
      <ToastStack persistent>
        <Show when={away()}>
          <p>{'The host is away'}</p>
        </Show>
      </ToastStack>
    ));
    setAway(false);
    flush();
    expect(screen.getByText('The host is away')).toBeInTheDocument();
    await finishExits();
    expect(screen.queryByText('The host is away')).toBeNull();
  });
});

describe('FadeSwitch', () => {
  test('fades each new step in, never the first paint', () => {
    const [step, setStep] = createSignal('idle');
    renderUi(() => (
      <FadeSwitch stateKey={step()} dataSet={{ testid: 'fs' }}>
        <p>{step()}</p>
      </FadeSwitch>
    ));
    const host = screen.getByTestId('fs');
    expect(host).not.toHaveAttribute('data-swap');
    setStep('loading');
    flush();
    expect(host).toHaveAttribute('data-swap', 'odd');
    setStep('done');
    flush();
    expect(host).toHaveAttribute('data-swap', 'even');
  });
});
