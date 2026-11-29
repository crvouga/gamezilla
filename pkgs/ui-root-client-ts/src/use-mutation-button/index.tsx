/**
 * `useMutationButton` -- drive a {@link Button}'s `feedback` lifecycle from an
 * async operation. The button reads the same `idle -> loading -> success /
 * error` phases as `MutationModal`, but inline, and only shows what a person
 * would notice: an operation that answers within {@link LOADING_FACE_DELAY_MS}
 * (most local-first writes) never flashes the spinner. Success shows the
 * check for `successHoldMs` before `onSuccess` (or an auto-reset); with a
 * hold of 0 the button stays on its resting face and `onSuccess` runs at
 * once. Errors stay until retried. A press while one is in flight joins it.
 *
 * Use this for lightweight, no-confirm mutations where a full modal is
 * overkill -- joining a space, creating a space, saving a form field.
 *
 * Returned `buttonProps` / `fabProps` are reactive (getter-backed): spread
 * them straight onto the component (`<Button {...join.buttonProps} />`).
 *
 * @example
 * ```tsx
 * const join = useMutationButton({
 *   operation: () => joinSpace(spaceId),
 *   labels: {
 *     idle: t`Join space`,
 *     loading: t`Joining…`,
 *     success: t`Joined`,
 *     error: t`Couldn't join`,
 *   },
 * });
 * return <Button {...join.buttonProps} />;
 * ```
 */

import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';
import { type Accessor, createEffect, createSignal } from 'solid-js';
import type { ButtonProps } from '../button/index';
import type { ButtonFeedback } from '../button-face';
import type {
  MutationStateTransition,
  UseMutationLifecycleResult,
} from '../mutation-lifecycle';
import { useMutationLifecycle } from '../mutation-lifecycle';
import { MutationOutcomeUnknownError } from '../mutation-outcome-unknown-error';
import { useMutationSuccessHoldMs } from '../mutation-success-hold/index';

export type MutationButtonLabels = {
  /** Resting label (the action prompt). */
  idle: JSX.Element;
  loading?: JSX.Element | undefined;
  success?: JSX.Element | undefined;
  error?: JSX.Element | undefined;
};

export type UseMutationButtonParams = {
  /** An operation handing off to another page can release its own navigation guard. */
  operation: (allowDeparture: () => void) => Promise<void>;
  labels: MutationButtonLabels;
  /** Runs after the success face has been shown for `successHoldMs`. */
  onSuccess?: (() => void) | undefined;
  /** Side-effect notified on failure (e.g. structured logging). */
  onError?: ((error: Error) => void) | undefined;
  /** Side-effect notified on every phase change (sounds, analytics). */
  onPhaseChange?: ((transition: MutationStateTransition) => void) | undefined;
  /**
   * How long the success face shows before `onSuccess` runs and the button
   * resets to idle. Defaults to the env-provided hold, then 900ms.
   */
  successHoldMs?: number | undefined;
  /** Disable the button in the idle phase (e.g. failed validation). */
  disabled?: boolean | undefined;
};

/** Props to spread onto a {@link Button}. */
export type MutationButtonProps = Pick<
  ButtonProps,
  | 'title'
  | 'feedback'
  | 'loadingLabel'
  | 'successLabel'
  | 'errorLabel'
  | 'onClick'
  | 'onRetry'
  | 'disabled'
>;

/** Props to spread onto a `FloatingActionButton`. */
export type MutationFabProps = {
  feedback: ButtonFeedback;
  onClick: () => void;
  onRetry: () => void;
  disabled: boolean;
  'aria-label': string;
  label: JSX.Element;
  loadingLabel: JSX.Element | undefined;
  successLabel: JSX.Element | undefined;
  errorLabel: JSX.Element | undefined;
};

export type UseMutationButtonResult = {
  /** The operation's phase, for logic (disable a field while it runs). */
  feedback: Accessor<ButtonFeedback>;
  /** The face the button shows: `feedback` without a spinner too quick to see. */
  face: Accessor<ButtonFeedback>;
  /** Populated only while `feedback() === 'error'`. */
  error: Accessor<Error | null>;
  /** Run the operation; never rejects (failures surface via `feedback`). */
  run: () => Promise<void>;
  /** Return to idle and drop any captured error. */
  reset: () => void;
  buttonProps: MutationButtonProps;
  fabProps: MutationFabProps;
};

export const DEFAULT_SUCCESS_HOLD_MS = 900;

/**
 * How long an operation runs before its button shows the spinner. Below
 * this a wait reads as instant, and a spinner would only flicker.
 */
export const LOADING_FACE_DELAY_MS = 400;

function nodeToAriaLabel(value: JSX.Element): string {
  if (typeof value === 'string') return value;
  if (value instanceof Element) return value.textContent;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '';
}

export function ariaLabelForPhase(
  phase: ButtonFeedback,
  labels: MutationButtonLabels
): string {
  switch (phase) {
    case 'loading':
      return nodeToAriaLabel(labels.loading ?? labels.idle);
    case 'success':
      return nodeToAriaLabel(labels.success ?? labels.idle);
    case 'error':
      return nodeToAriaLabel(labels.error ?? labels.idle);
    default:
      return nodeToAriaLabel(labels.idle);
  }
}

/**
 * The face a mutation button shows, and the success hold that ends its run.
 * The spinner waits {@link LOADING_FACE_DELAY_MS}; a hold of 0 skips the
 * check and runs `onSuccess` at once.
 */
function useButtonFace(args: {
  lifecycle: UseMutationLifecycleResult;
  holdMs: () => number;
  onSuccess: () => void;
}): Accessor<ButtonFeedback> {
  const { lifecycle, holdMs } = args;
  const timers = useTimers();
  // Whether this run has been slow enough to show its spinner.
  const [waited, setWaited] = createSignal(false);
  createEffect(
    () => lifecycle.phase() === 'loading',
    (loading) => {
      if (!loading) return undefined;
      setWaited(false);
      const id = timers.setTimeout(
        () => setWaited(true),
        LOADING_FACE_DELAY_MS
      );
      return () => timers.clearTimeout(id);
    }
  );
  const face = (): ButtonFeedback => {
    const phase = lifecycle.phase();
    if (phase === 'loading') return waited() ? 'loading' : 'idle';
    if (phase === 'success') return holdMs() > 0 ? 'success' : 'idle';
    return phase;
  };

  const finish = (): void => {
    try {
      args.onSuccess();
    } finally {
      lifecycle.reset();
    }
  };
  createEffect(
    () => (lifecycle.phase() === 'success' ? holdMs() : undefined),
    (hold) => {
      if (hold === undefined) return undefined;
      // Nothing to show: carry on at once rather than after a blank beat.
      if (hold === 0) {
        finish();
        return undefined;
      }
      const id = timers.setTimeout(finish, hold);
      return () => timers.clearTimeout(id);
    }
  );
  return face;
}

export function useMutationButton(
  params: UseMutationButtonParams
): UseMutationButtonResult {
  const { t } = useLingui();
  const envHoldMs = useMutationSuccessHoldMs();
  const holdMs = (): number =>
    params.successHoldMs ?? envHoldMs ?? DEFAULT_SUCCESS_HOLD_MS;
  const lifecycle = useMutationLifecycle({
    operation: (allowDeparture) => params.operation(allowDeparture),
    onError: (error) => params.onError?.(error),
    onPhaseChange: (transition) => params.onPhaseChange?.(transition),
  });
  const errorLabel = (): JSX.Element =>
    lifecycle.error() instanceof MutationOutcomeUnknownError
      ? t`Not confirmed. Check again`
      : params.labels.error;
  const face = useButtonFace({
    lifecycle,
    holdMs,
    onSuccess: () => params.onSuccess?.(),
  });

  const click = (): void => {
    void lifecycle.run();
  };
  const disabled = (): boolean => params.disabled ?? false;

  const buttonProps: MutationButtonProps = {
    get title() {
      return params.labels.idle;
    },
    get feedback() {
      return face();
    },
    get loadingLabel() {
      return params.labels.loading;
    },
    get successLabel() {
      return params.labels.success;
    },
    get errorLabel() {
      return errorLabel();
    },
    onClick: click,
    onRetry: click,
    get disabled() {
      return disabled();
    },
  };

  const fabProps: MutationFabProps = {
    get feedback() {
      return face();
    },
    get label() {
      return params.labels.idle;
    },
    get loadingLabel() {
      return params.labels.loading;
    },
    get successLabel() {
      return params.labels.success;
    },
    get errorLabel() {
      return errorLabel();
    },
    onClick: click,
    onRetry: click,
    get disabled() {
      return disabled();
    },
    get 'aria-label'() {
      return ariaLabelForPhase(face(), {
        ...params.labels,
        error: errorLabel(),
      });
    },
  };

  return {
    feedback: lifecycle.phase,
    face,
    error: lifecycle.error,
    run: lifecycle.run,
    reset: lifecycle.reset,
    buttonProps,
    fabProps,
  };
}
