import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';
import { type Accessor, createEffect, onCleanup, untrack } from 'solid-js';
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
import { type ToastDismiss, type Toaster, useToast } from '../toaster/index';
import { LOADING_FACE_DELAY_MS, useSlowLoading } from '../use-slow-loading';

export { LOADING_FACE_DELAY_MS };

export type MutationButtonLabels = {
  idle: JSX.Element;
  loading?: JSX.Element | undefined;
  success?: string | undefined;
  error?: string | undefined;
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
  phase: Accessor<MutationPhase>;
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

type OutcomeArgs = {
  lifecycle: UseMutationLifecycleResult;
  labels: () => MutationButtonLabels;
  onSuccess: () => void;
  disabled: () => boolean;
};

function reportSuccess(args: OutcomeArgs, toast: Toaster): void {
  const success = args.labels().success;
  if (success !== undefined) toast.success(success, { cue: 'none' });
  try {
    args.onSuccess();
  } finally {
    args.lifecycle.reset();
  }
}

type FailureTexts = {
  readonly unconfirmed: string;
  readonly generic: string;
  readonly checkAgain: string;
  readonly tryAgain: string;
};

function reportFailure(
  args: OutcomeArgs,
  toast: Toaster,
  texts: FailureTexts
): ToastDismiss {
  const { lifecycle } = args;
  const unknown = lifecycle.error() instanceof MutationOutcomeUnknownError;
  const dismiss = toast.error(
    unknown ? texts.unconfirmed : (args.labels().error ?? texts.generic),
    {
      cue: 'none',
      retry: {
        label: unknown ? texts.checkAgain : texts.tryAgain,
        onClick: () => {
          if (!args.disabled()) void lifecycle.run();
        },
      },
    }
  );
  lifecycle.reset();
  return dismiss;
}

function useOutcomeToasts(args: OutcomeArgs): void {
  const { t } = useLingui();
  const toast = useToast();
  const texts = (): FailureTexts => ({
    unconfirmed: t`Not confirmed yet`,
    generic: t`Something went wrong`,
    checkAgain: t`Check again`,
    tryAgain: t`Try again`,
  });
  let failure: ToastDismiss | undefined;
  const clearFailure = (): void => {
    failure?.();
    failure = undefined;
  };
  onCleanup(clearFailure);
  createEffect(
    () => args.lifecycle.phase(),
    (phase) => {
      untrack(() => {
        if (phase === 'loading') clearFailure();
        if (phase === 'success') {
          clearFailure();
          reportSuccess(args, toast);
        }
        if (phase === 'error') failure = reportFailure(args, toast, texts());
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
    disabled: () => params.disabled ?? false,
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
