import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';
import { type Accessor, createEffect, untrack } from 'solid-js';
import type { ButtonProps } from '../button/index';
import type { ButtonPhase } from '../button-face';
import type {
  MutationCompletion,
  MutationPhase,
  MutationStateTransition,
  UseMutationLifecycleResult,
} from '../mutation-lifecycle';
import { useMutationLifecycle } from '../mutation-lifecycle';
import { MutationOutcomeUnknownError } from '../mutation-outcome-unknown-error';
import type { UiCue } from '../theme-context/index';
import { useToast } from '../toaster/index';
import { LOADING_FACE_DELAY_MS, useSlowLoading } from '../use-slow-loading';

export { LOADING_FACE_DELAY_MS };

export type MutationButtonLabels = {
  idle: JSX.Element;
  /** Caption beside the spinner while the action is pending. */
  loading?: JSX.Element | undefined;
  /**
   * What the success toast says ("Saved"). Leave it out when the screen
   * itself shows the result (the new space opening) and a toast would only
   * repeat it.
   */
  success?: JSX.Element | undefined;
  /** What the failure toast says ("Couldn't save"). Defaults to a generic one. */
  error?: JSX.Element | undefined;
};

export type UseMutationButtonParams = {
  operation: (allowDeparture: () => void) => MutationCompletion;
  labels: MutationButtonLabels;
  onSuccess?: (() => void) | undefined;
  onError?: ((error: Error) => void) | undefined;
  onPhaseChange?: ((transition: MutationStateTransition) => void) | undefined;
  disabled?: boolean | undefined;
  successCue?: UiCue | undefined;
  errorCue?: UiCue | undefined;
};

export type MutationButtonProps = Pick<
  ButtonProps,
  'title' | 'loading' | 'loadingLabel' | 'onClick' | 'disabled' | 'cue'
>;

export type MutationFabProps = {
  cue: 'none';
  loading: boolean;
  onClick: () => void;
  disabled: boolean;
  'aria-label': string;
  label: JSX.Element;
  loadingLabel: JSX.Element | undefined;
};

export type UseMutationButtonResult = {
  /** The raw lifecycle phase; `success` and `error` last for one tick. */
  phase: Accessor<MutationPhase>;
  /** What the control shows: the label, or the spinner once the wait is long. */
  face: Accessor<ButtonPhase>;
  error: Accessor<Error | null>;
  run: () => Promise<void>;
  reset: () => void;
  buttonProps: MutationButtonProps;
  fabProps: MutationFabProps;
};

function nodeToAriaLabel(value: JSX.Element): string {
  if (typeof value === 'string') return value;
  if (value instanceof Element) return value.textContent;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '';
}

export function ariaLabelForPhase(
  phase: ButtonPhase,
  labels: MutationButtonLabels
): string {
  return nodeToAriaLabel(
    phase === 'loading' ? (labels.loading ?? labels.idle) : labels.idle
  );
}

/**
 * Tells the person how the action went, then lets the control forget it:
 * a success toast (when the labels give one), a failure toast with a way to
 * try again. The button itself only ever shows its label or its spinner.
 */
function useOutcomeToasts(args: {
  lifecycle: UseMutationLifecycleResult;
  labels: () => MutationButtonLabels;
  onSuccess: () => void;
}): void {
  const { t } = useLingui();
  const toast = useToast();
  const { lifecycle } = args;
  createEffect(
    () => lifecycle.phase(),
    (phase) => {
      untrack(() => {
        if (phase === 'success') {
          const success = args.labels().success;
          if (success !== undefined) toast.success(success, { cue: 'none' });
          try {
            args.onSuccess();
          } finally {
            lifecycle.reset();
          }
          return;
        }
        if (phase !== 'error') return;
        const unknown = lifecycle.error() instanceof MutationOutcomeUnknownError;
        toast.error(
          unknown
            ? t`Not confirmed yet`
            : (args.labels().error ?? t`Something went wrong`),
          {
            cue: 'none',
            retry: {
              label: unknown ? t`Check again` : t`Try again`,
              onClick: () => void lifecycle.run(),
            },
          }
        );
        lifecycle.reset();
      });
    }
  );
}

type MutationBindings = {
  params: UseMutationButtonParams;
  face: Accessor<ButtonPhase>;
  click: () => void;
  disabled: () => boolean;
};

function mutationButtonProps(bindings: MutationBindings): MutationButtonProps {
  const { params, face, click, disabled } = bindings;
  return {
    cue: 'none',
    get title() {
      return params.labels.idle;
    },
    get loading() {
      return face() === 'loading';
    },
    get loadingLabel() {
      return params.labels.loading;
    },
    onClick: click,
    get disabled() {
      return disabled();
    },
  };
}

function mutationFabProps(bindings: MutationBindings): MutationFabProps {
  const { params, face, click, disabled } = bindings;
  return {
    cue: 'none',
    get loading() {
      return face() === 'loading';
    },
    get label() {
      return params.labels.idle;
    },
    get loadingLabel() {
      return params.labels.loading;
    },
    onClick: click,
    get disabled() {
      return disabled();
    },
    get 'aria-label'() {
      return ariaLabelForPhase(face(), params.labels);
    },
  };
}

export function useMutationButton(
  params: UseMutationButtonParams
): UseMutationButtonResult {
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
  const slow = useSlowLoading(lifecycle.phase);
  const face = (): ButtonPhase => (slow() ? 'loading' : 'idle');
  useOutcomeToasts({
    lifecycle,
    labels: () => params.labels,
    onSuccess: () => params.onSuccess?.(),
  });
  const click = (): void => {
    void lifecycle.run();
  };
  const bindings: MutationBindings = {
    params,
    face,
    click,
    disabled: () => params.disabled ?? false,
  };
  return {
    phase: lifecycle.phase,
    face,
    error: lifecycle.error,
    run: lifecycle.run,
    reset: lifecycle.reset,
    buttonProps: mutationButtonProps(bindings),
    fabProps: mutationFabProps(bindings),
  };
}
