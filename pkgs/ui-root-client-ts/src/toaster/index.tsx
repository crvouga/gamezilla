import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import {
  createContext,
  createSignal,
  onCleanup,
  Show,
  useContext,
} from 'solid-js';
import { Button } from '../button/index';
import { Notice, type NoticeTone } from '../notice/index';
import type { UiCueChoice } from '../theme-context/index';
import { ToastStack } from '../toast-stack/index';

/** How long a toast stays when it asks nothing of the person. */
export const TOAST_DURATION_MS = 5000;

export type ToastTone = Extract<NoticeTone, 'success' | 'error' | 'info'>;

export type ToastRetry = {
  readonly label?: JSX.Element | undefined;
  readonly onClick: () => void;
};

export type ToastOptions = {
  /**
   * A way forward for a failure ("Try again"). A toast with one stays until
   * it is used or dismissed; every other toast leaves by itself.
   */
  readonly retry?: ToastRetry | undefined;
  /**
   * The sound it plays; the tone's by default. `none` when the outcome it
   * reports already played its own (a mutation's success or error cue).
   */
  readonly cue?: UiCueChoice | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  readonly dataSet?: ComponentDataSet | undefined;
};

export type Toaster = {
  /** The action worked. Say what happened: "Bug report sent". */
  readonly success: (message: JSX.Element, options?: ToastOptions) => void;
  /** The action failed. Say what did not happen, and offer `retry` if it can. */
  readonly error: (message: JSX.Element, options?: ToastOptions) => void;
  /** A neutral word about something that is not an outcome. */
  readonly info: (message: JSX.Element, options?: ToastOptions) => void;
};

type Toast = {
  readonly id: number;
  readonly tone: ToastTone;
  readonly message: JSX.Element;
  readonly options: ToastOptions;
};

const NOTHING_TO_SAY: Toaster = {
  success: () => undefined,
  error: () => undefined,
  info: () => undefined,
};

const ToasterContext = createContext<Toaster | null>(null);

/**
 * `useToast` -- the one way an action tells the person how it went when it
 * did not happen inside a dialog: a short card floats over the screen
 * (`ToastStack`), then leaves. The control that was pressed never changes
 * its face and the page never changes its layout. Outside a
 * {@link ToastProvider} (an isolated test) it says nothing.
 *
 * @example
 * ```tsx
 * const toast = useToast();
 * toast.success(t`Bug report sent`);
 * toast.error(t`Couldn't save`, { retry: { onClick: save } });
 * ```
 */
export function useToast(): Toaster {
  return useContext(ToasterContext) ?? NOTHING_TO_SAY;
}

function ToastCard(props: {
  readonly toast: Toast;
  readonly onDismiss: () => void;
}): JSX.Element {
  const { t } = useLingui();
  const retry = (): ToastRetry | undefined => props.toast.options.retry;
  return (
    <Notice
      tone={props.toast.tone}
      cue={props.toast.options.cue}
      onDismiss={props.onDismiss}
      dataSet={{ testid: 'toast', ...props.toast.options.dataSet }}
    >
      <div class="box gap-2 items-start">
        <p class="text textCaption">{props.toast.message}</p>
        <Show when={retry()}>
          {(action) => (
            <Button
              title={action().label ?? t`Try again`}
              intent="neutral"
              variant="outline"
              size="sm"
              cue="retry"
              onClick={() => {
                props.onDismiss();
                action().onClick();
              }}
              dataSet={{ testid: 'toast-retry' }}
            />
          )}
        </Show>
      </div>
    </Notice>
  );
}

/**
 * Hosts {@link useToast} for the whole app: one toast at a time, the newest
 * replacing the last, in the shared `ToastStack` host. Mount once, above
 * every screen.
 */
export function ToastProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const timers = useTimers();
  const [current, setCurrent] = createSignal<Toast | null>(null);
  let nextId = 0;
  let timer: unknown = null;
  const stopTimer = (): void => {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
  };
  onCleanup(stopTimer);
  const dismiss = (id: number): void => {
    if (current()?.id !== id) return;
    stopTimer();
    setCurrent(null);
  };
  const show =
    (tone: ToastTone) =>
    (message: JSX.Element, options: ToastOptions = {}): void => {
      stopTimer();
      nextId += 1;
      const id = nextId;
      setCurrent({ id, tone, message, options });
      if (options.retry === undefined) {
        timer = timers.setTimeout(() => dismiss(id), TOAST_DURATION_MS);
      }
    };
  const toaster: Toaster = {
    success: show('success'),
    error: show('error'),
    info: show('info'),
  };
  return (
    <ToasterContext value={toaster}>
      {props.children}
      <ToastStack>
        <Show when={current()} keyed>
          {(toast) => (
            <ToastCard toast={toast} onDismiss={() => dismiss(toast.id)} />
          )}
        </Show>
      </ToastStack>
    </ToasterContext>
  );
}
