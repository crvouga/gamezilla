import { describe, expect, mock, test } from 'bun:test';
import type { MutationStateTransition } from '@pkgs/ui-root-client-ts/mutation-lifecycle';
import { useMutationLifecycle } from '@pkgs/ui-root-client-ts/mutation-lifecycle';
import {
  MutationModal,
  resolveMutationSurfaceClose,
} from '@pkgs/ui-root-client-ts/mutation-modal';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { LOADING_FACE_DELAY_MS } from '@pkgs/ui-root-client-ts/use-slow-loading';
import { fireEvent, screen } from '@solidjs/testing-library';
import userEvent from '@testing-library/user-event';
import { flush, Show } from 'solid-js';
import { mustQuery, renderUi } from './render';

function mount(args: {
  operation: () => Promise<void>;
  onClose?: () => void;
  onSuccess?: () => void;
  onPhaseChange?: (t: MutationStateTransition) => void;
}) {
  return renderUi(() => (
    <SurfaceStackProvider>
      <MutationModal
        visible
        onClose={args.onClose ?? (() => {})}
        onSuccess={args.onSuccess}
        onPhaseChange={args.onPhaseChange}
        title="Stop space?"
        message="Everyone will leave."
        submitLabel="Stop space"
        variant="destructive"
        operation={args.operation}
        loadingLabel="Ending…"
        successTitle="Space stopped"
        successBody="Everyone is out."
        submitDataSet={{ testid: 'submit' }}
        successDataSet={{ testid: 'success' }}
        dismissDataSet={{ testid: 'dismiss' }}
      />
    </SurfaceStackProvider>
  ));
}

type ObservedTarget = { target: Element; callback: () => void };

function stubResizeObserver(observed: ObservedTarget[]): () => void {
  const original = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    readonly #notify: () => void;
    constructor(callback: ResizeObserverCallback) {
      this.#notify = () => callback([], this);
    }
    observe(target: Element): void {
      observed.push({ target, callback: this.#notify });
    }
    unobserve(): void {}
    disconnect(): void {}
  };
  return () => {
    globalThis.ResizeObserver = original;
  };
}

function registerIdleToSuccessFlow(): void {
  test('idle → loading → success; Done dismisses and fires onSuccess', async () => {
    const user = userEvent.setup();
    const onClose = mock();
    const onSuccess = mock();
    const phases: string[] = [];
    const r = mount({
      operation: () =>
        new Promise<void>((resolve) => {
          r.timers.setTimeout(resolve, 500);
        }),
      onClose,
      onSuccess,
      onPhaseChange: (t) => phases.push(t.to),
    });
    expect(
      screen.getByRole('dialog', { name: 'Stop space?' })
    ).toBeInTheDocument();
    const phaseBand = mustQuery('[data-component="MutationStateTransition"]');
    expect(phaseBand).toHaveAttribute('data-phase', 'idle');
    expect(screen.getByText('Everyone will leave.')).toBeInTheDocument();
    const submit = screen.getByTestId('submit');
    expect(submit).toHaveAttribute('data-intent', 'danger');
    expect(submit).toHaveAttribute('data-agent-confirm', 'Stop space');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();

    fireEvent.click(submit);
    expect(phaseBand).toHaveAttribute('data-phase', 'loading');
    r.clock.advance(LOADING_FACE_DELAY_MS - 1);
    expect(screen.queryByText('Ending…')).toBeNull();
    expect(screen.getByText('Everyone will leave.')).toBeInTheDocument();
    r.clock.advance(1);
    expect(await screen.findByText('Ending…')).toBeInTheDocument();
    // regression: mutation-modal-traps-unconfirmed-command
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(
      screen.getAllByRole('button', { name: 'Close' }).length
    ).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();

    r.clock.advance(500 - LOADING_FACE_DELAY_MS - 1);
    expect(screen.getByText('Ending…')).toBeInTheDocument();
    r.clock.advance(1);
    const success = await screen.findByTestId('success');
    expect(success).toHaveAttribute('role', 'status');
    expect(
      screen.getByRole('dialog', { name: 'Space stopped' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Stop space?' })).toBeNull();
    expect(success).toHaveTextContent('Everyone is out.');
    expect(phaseBand).toHaveAttribute('data-phase', 'success');

    fireEvent.click(screen.getByTestId('dismiss'));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(phases).toEqual(['loading', 'success']);
  });
}

function registerQuickAnswers(): void {
  test('a quick answer goes from the confirm straight to its outcome', async () => {
    const seen = new Set<string>();
    const r = mount({
      operation: () =>
        new Promise<void>((resolve) => {
          r.timers.setTimeout(resolve, LOADING_FACE_DELAY_MS - 100);
        }),
    });
    const record = (): void => {
      if (screen.queryByText('Ending…') !== null) seen.add('loading');
    };
    const observer = new MutationObserver(record);
    observer.observe(document.body, { childList: true, subtree: true });
    fireEvent.click(screen.getByTestId('submit'));
    r.clock.advance(LOADING_FACE_DELAY_MS - 100);
    expect(await screen.findByTestId('success')).toBeInTheDocument();
    observer.disconnect();
    expect(seen.has('loading')).toBe(false);
  });

  test('a quick retry keeps the error on screen until the outcome arrives', async () => {
    let attempt = 0;
    const r = mount({
      operation: () => {
        attempt += 1;
        if (attempt === 1) return Promise.reject(new Error('room is locked'));
        return new Promise<void>((resolve) => {
          r.timers.setTimeout(resolve, LOADING_FACE_DELAY_MS - 100);
        });
      },
    });
    fireEvent.click(screen.getByTestId('submit'));
    expect(await screen.findByText('room is locked')).toBeInTheDocument();
    const face = mustQuery('[data-component="FadeSwitch"]');
    expect(face).toHaveAttribute('data-state-key', 'error');

    fireEvent.click(screen.getByTestId('submit'));
    expect(face).toHaveAttribute('data-state-key', 'error');
    expect(screen.getByText('room is locked')).toBeInTheDocument();
    expect(screen.queryByText('Everyone will leave.')).toBeNull();
    r.clock.advance(LOADING_FACE_DELAY_MS - 100);
    expect(await screen.findByTestId('success')).toBeInTheDocument();
    expect(face).toHaveAttribute('data-state-key', 'success');
  });
}

function registerOutcomeMotion(): void {
  test('the outcome fades in and the frame glides to its measured height', async () => {
    const observed: ObservedTarget[] = [];
    const restoreResizeObserver = stubResizeObserver(observed);
    try {
      const r = mount({
        operation: () =>
          new Promise<void>((resolve) => {
            r.timers.setTimeout(resolve, LOADING_FACE_DELAY_MS - 100);
          }),
      });
      const face = mustQuery('[data-component="FadeSwitch"]');
      const frame = face.parentElement?.parentElement;
      const content = face.parentElement;
      if (!(frame instanceof HTMLElement) || !(content instanceof HTMLElement))
        throw new Error('phase frame missing');
      const measure = (px: number): void => {
        Object.defineProperty(content, 'offsetHeight', {
          configurable: true,
          value: px,
        });
        for (const entry of observed) {
          if (entry.target === content) entry.callback();
        }
        flush();
      };
      measure(120);
      expect(
        await screen.findByText('Everyone will leave.')
      ).toBeInTheDocument();
      expect(frame.style.height).toBe('120px');
      expect(face).toHaveAttribute('data-state-key', 'idle');
      expect(face).not.toHaveAttribute('data-swap');

      fireEvent.click(screen.getByTestId('submit'));
      expect(face).toHaveAttribute('data-state-key', 'idle');
      r.clock.advance(LOADING_FACE_DELAY_MS - 100);
      expect(await screen.findByTestId('success')).toBeInTheDocument();
      expect(face).toHaveAttribute('data-state-key', 'success');
      expect(face).toHaveAttribute('data-swap', 'odd');
      expect(frame).toHaveAttribute('data-face', 'success');

      measure(264);
      expect(frame.style.height).toBe('264px');
      expect(frame).not.toHaveAttribute('data-resizing');
    } finally {
      restoreResizeObserver();
    }
  });
}

function registerErrorRetry(): void {
  test('error phase is retryable and cancel closes', async () => {
    const onClose = mock();
    const onError = mock();
    const operation = mock<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('room is locked'))
      .mockResolvedValueOnce(undefined);
    renderUi(() => (
      <SurfaceStackProvider>
        <MutationModal
          visible
          onClose={onClose}
          onError={onError}
          title="Rename"
          message="Pick a new name"
          submitLabel="Save"
          operation={operation}
          successTitle="Renamed"
          errorTitle="Could not rename"
          cancelDataSet={{ testid: 'cancel-refused-command' }}
          errorDataSet={{ testid: 'refused-command' }}
          retryLabel="Retry now"
        />
      </SurfaceStackProvider>
    ));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not rename');
    expect(alert).toHaveTextContent('room is locked');
    expect(screen.getByTestId('refused-command')).toBe(alert);
    expect(onError).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('cancel-refused-command'));
    expect(onClose).toHaveBeenCalledTimes(1);

    const retry = screen.getByRole('button', { name: 'Retry now' });
    expect(retry).toHaveAttribute('data-agent-confirm', 'Save');
    expect(screen.getByRole('button', { name: 'Cancel' })).not.toHaveAttribute(
      'data-agent-confirm'
    );
    fireEvent.click(retry);
    expect(operation).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('Renamed')).toBeInTheDocument();
  });
}

function registerChildrenSlot(): void {
  test('custom children replace the message in the idle body', () => {
    renderUi(() => (
      <SurfaceStackProvider>
        <MutationModal
          visible
          onClose={() => {}}
          title="Form"
          message="ignored"
          submitLabel="Save"
          submitDisabled
          operation={() => Promise.resolve()}
          successTitle="Saved"
        >
          <span data-testid="field">field</span>
        </MutationModal>
      </SurfaceStackProvider>
    ));
    expect(screen.getByTestId('field')).toBeInTheDocument();
    expect(screen.queryByText('ignored')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });
}

function registerPhoneLayout(): void {
  test('on a phone a form takes the full dialog width and a confirm stays inset', () => {
    const widths: Record<string, string | null> = {};
    for (const form of [true, false]) {
      const { unmount } = renderUi(
        () => (
          <SurfaceStackProvider>
            <Show
              when={form}
              fallback={
                <MutationModal
                  visible
                  onClose={() => {}}
                  title="Stop space?"
                  message="Everyone leaves."
                  submitLabel="Stop space"
                  operation={() => Promise.resolve()}
                  successTitle="Ended"
                />
              }
            >
              <MutationModal
                visible
                onClose={() => {}}
                title="Rename"
                submitLabel="Save"
                operation={() => Promise.resolve()}
                successTitle="Saved"
              >
                <span>field</span>
              </MutationModal>
            </Show>
          </SurfaceStackProvider>
        ),
        { width: 390, height: 844 }
      );
      widths[form ? 'form' : 'confirm'] = mustQuery(
        '[data-component="ModalContent"]'
      ).getAttribute('data-size');
      unmount();
    }
    expect(widths).toEqual({ form: 'fullWidth', confirm: 'small' });
  });
}

function registerSurfaceClose(): void {
  test('re-exports the shared lifecycle and resolves surface close per phase', () => {
    expect(typeof useMutationLifecycle).toBe('function');
    const onClose = mock();
    const dismissSuccess = mock();
    resolveMutationSurfaceClose({ phase: 'loading', onClose, dismissSuccess });
    expect(onClose).toHaveBeenCalledTimes(1);
    resolveMutationSurfaceClose({ phase: 'success', onClose, dismissSuccess });
    expect(dismissSuccess).toHaveBeenCalledTimes(1);
    resolveMutationSurfaceClose({ phase: 'error', onClose, dismissSuccess });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
}

describe('MutationModal', () => {
  registerIdleToSuccessFlow();
  registerQuickAnswers();
  registerOutcomeMotion();
  registerErrorRetry();
  registerChildrenSlot();
  registerPhoneLayout();
  registerSurfaceClose();
});
