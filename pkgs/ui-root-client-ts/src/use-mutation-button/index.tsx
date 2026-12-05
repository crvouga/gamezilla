import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';
import { type Accessor, createEffect } from 'solid-js';
import type { ButtonProps } from '../button/index';
import type { ButtonFeedback } from '../button-face';
import type {
  MutationCompletion,
  MutationStateTransition,
  UseMutationLifecycleResult,
} from '../mutation-lifecycle';
import { useMutationLifecycle } from '../mutation-lifecycle';
import { MutationOutcomeUnknownError } from '../mutation-outcome-unknown-error';
import { useMutationSuccessHoldMs } from '../mutation-success-hold/index';
import type { UiCue } from '../theme-context/index';
import { LOADING_FACE_DELAY_MS, useSlowLoading } from '../use-slow-loading';

export { LOADING_FACE_DELAY_MS };

export type MutationButtonLabels = {
  idle: JSX.Element;
  loading?: JSX.Element | undefined;
  success?: JSX.Element | undefined;
  error?: JSX.Element | undefined;
};

export type UseMutationButtonParams = {
  operation: (allowDeparture: () => void) => MutationCompletion;
  labels: MutationButtonLabels;
  onSuccess?: (() => void) | undefined;
  onError?: ((error: Error) => void) | undefined;
  onPhaseChange?: ((transition: MutationStateTransition) => void) | undefined;
  successHoldMs?: number | undefined;
  disabled?: boolean | undefined;
  successCue?: UiCue | undefined;
  errorCue?: UiCue | undefined;
};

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
  | 'cue'
>;

export type MutationFabProps = {
  cue: 'none';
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
  feedback: Accessor<ButtonFeedback>;
  face: Accessor<ButtonFeedback>;
  error: Accessor<Error | null>;
  run: () => Promise<void>;
  reset: () => void;
  buttonProps: MutationButtonProps;
  fabProps: MutationFabProps;
};

export const DEFAULT_SUCCESS_HOLD_MS = 900;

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

function useButtonFace(args: {
  lifecycle: UseMutationLifecycleResult;
  holdMs: () => number;
  onSuccess: () => void;
}): Accessor<ButtonFeedback> {
  const { lifecycle, holdMs } = args;
  const timers = useTimers();
  const slow = useSlowLoading(lifecycle.phase);
  const face = (): ButtonFeedback => {
    const phase = lifecycle.phase();
    if (phase === 'loading') return slow() ? 'loading' : 'idle';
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

type MutationBindings = {
  params: UseMutationButtonParams;
  face: Accessor<ButtonFeedback>;
  errorLabel: () => JSX.Element;
  click: () => void;
  disabled: () => boolean;
};

function mutationButtonProps(bindings: MutationBindings): MutationButtonProps {
  const { params, face, errorLabel, click, disabled } = bindings;
  return {
    cue: 'none',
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
}

function mutationFabProps(bindings: MutationBindings): MutationFabProps {
  const { params, face, errorLabel, click, disabled } = bindings;
  return {
    cue: 'none',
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
    get successCue() {
      return params.successCue;
    },
    get errorCue() {
      return params.errorCue;
    },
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
  const bindings: MutationBindings = {
    params,
    face,
    errorLabel,
    click,
    disabled: () => params.disabled ?? false,
  };
  return {
    feedback: lifecycle.phase,
    face,
    error: lifecycle.error,
    run: lifecycle.run,
    reset: lifecycle.reset,
    buttonProps: mutationButtonProps(bindings),
    fabProps: mutationFabProps(bindings),
  };
}
