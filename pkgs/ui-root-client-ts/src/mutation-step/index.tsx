import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Switch } from 'solid-js';
import type {
  MutationPhase,
  MutationStateTransition,
} from '../mutation-lifecycle';
import { useMutationLifecycle } from '../mutation-lifecycle';
import type {
  MutationModalIds,
  MutationModalLabels,
} from '../mutation-modal-parts/index';
import {
  MutationError,
  MutationIdle,
  MutationLoading,
  MutationSuccess,
} from '../mutation-modal-parts/index';
import type { UiCue } from '../theme-context/index';
import { useSlowLoading } from '../use-slow-loading';
import { MutationPhaseFrame } from './phase-frame';

export type MutationStepProps = {
  /** Closes the step (Cancel, Close while pending, Done after success). */
  onClose: () => void;
  title: JSX.Element;
  /** Plain confirmation copy. Ignored when `children` is provided. */
  message?: JSX.Element | undefined;
  /**
   * What the confirm is about (a person's full handle), on its own line
   * above `message`; keeps the title short. Ignored with `children`.
   */
  subject?: JSX.Element | undefined;
  /** Custom idle-phase body (e.g. form fields). Takes precedence over `message`. */
  children?: JSX.Element | undefined;
  /** The mutation to run on submit. */
  operation: () => Promise<void>;
  submitLabel: JSX.Element;
  cancelLabel?: JSX.Element | undefined;
  /** Submit button color role. Defaults to `'default'`. */
  variant?: 'default' | 'destructive' | undefined;
  /** Disable the submit button (e.g. failed form validation). */
  submitDisabled?: boolean | undefined;
  /** Caption under the spinner while running. */
  loadingLabel?: JSX.Element | undefined;
  successTitle: JSX.Element;
  successBody?: JSX.Element | undefined;
  /** Defaults to a generic localized failure title. */
  errorTitle?: JSX.Element | undefined;
  /** Success dismiss button label. Defaults to "Done". */
  dismissLabel?: JSX.Element | undefined;
  /** Error retry button label. Defaults to "Try again". */
  retryLabel?: JSX.Element | undefined;
  /** Notified on failure (e.g. logging). */
  onError?: ((error: Error) => void) | undefined;
  /** Side-effect on every phase change (sounds, analytics). */
  onPhaseChange?: ((transition: MutationStateTransition) => void) | undefined;
  /** Optional hook after the user dismisses the success state. Prefer staying on screen. */
  onSuccess?: (() => void) | undefined;
  /** The sound cue a finished operation plays instead of the generic success. */
  successCue?: UiCue | undefined;
  /** The sound cue a failed operation plays instead of the generic error. */
  errorCue?: UiCue | undefined;
  /** `data-*` identifiers for the confirm/submit button, including retry after failure. */
  submitDataSet?: ComponentDataSet | undefined;
  /** `data-*` identifiers for the idle-phase cancel button. */
  cancelDataSet?: ComponentDataSet | undefined;
  /** `data-*` identifiers for the success-state block. */
  successDataSet?: ComponentDataSet | undefined;
  /** `data-*` identifiers for the error-state block. */
  errorDataSet?: ComponentDataSet | undefined;
  /** `data-*` identifiers for the success-phase dismiss button. */
  dismissDataSet?: ComponentDataSet | undefined;
};

export type MutationStep = {
  readonly phase: () => MutationPhase;
  readonly title: () => JSX.Element;
  readonly close: () => void;
  readonly reset: () => void;
  readonly Body: () => JSX.Element;
};

export function resolveMutationSurfaceClose(args: {
  phase: MutationPhase;
  onClose: () => void;
  dismissSuccess: () => void;
}): void {
  if (args.phase === 'success') {
    args.dismissSuccess();
    return;
  }
  args.onClose();
}

function stepLabels(props: MutationStepProps): MutationModalLabels {
  return {
    get submitLabel() {
      return props.submitLabel;
    },
    get cancelLabel() {
      return props.cancelLabel;
    },
    get loadingLabel() {
      return props.loadingLabel;
    },
    get successTitle() {
      return props.successTitle;
    },
    get successBody() {
      return props.successBody;
    },
    get errorTitle() {
      return props.errorTitle;
    },
    get dismissLabel() {
      return props.dismissLabel;
    },
    get retryLabel() {
      return props.retryLabel;
    },
  };
}

function stepIds(props: MutationStepProps): MutationModalIds {
  return {
    get submitDataSet() {
      return props.submitDataSet;
    },
    get cancelDataSet() {
      return props.cancelDataSet;
    },
    get successDataSet() {
      return props.successDataSet;
    },
    get errorDataSet() {
      return props.errorDataSet;
    },
    get dismissDataSet() {
      return props.dismissDataSet;
    },
  };
}

type SettledFace = {
  readonly phase: MutationPhase;
  readonly error: Error | null;
};

function MutationStepFace(props: {
  step: MutationStepProps;
  labels: MutationModalLabels;
  ids: MutationModalIds;
  phase: MutationPhase;
  settledError: Error | null;
  close: () => void;
  run: () => void;
  dismissSuccess: () => void;
}): JSX.Element {
  return (
    <Switch
      fallback={
        <MutationIdle
          labels={props.labels}
          ids={props.ids}
          message={props.step.message}
          subject={props.step.subject}
          destructive={props.step.variant === 'destructive'}
          submitDisabled={props.step.submitDisabled ?? false}
          onRun={props.run}
          onClose={props.close}
        >
          {props.step.children}
        </MutationIdle>
      }
    >
      <Match when={props.phase === 'loading'}>
        <MutationLoading labels={props.labels} onClose={props.close} />
      </Match>
      <Match when={props.phase === 'success'}>
        <MutationSuccess
          labels={props.labels}
          ids={props.ids}
          onDismiss={props.dismissSuccess}
        />
      </Match>
      <Match when={props.phase === 'error'}>
        <MutationError
          ids={props.ids}
          labels={props.labels}
          error={props.settledError}
          form={props.step.children}
          onRetry={props.run}
          onClose={props.close}
        />
      </Match>
    </Switch>
  );
}

function MutationStepBody(props: {
  step: MutationStepProps;
  labels: MutationModalLabels;
  ids: MutationModalIds;
  phase: MutationPhase;
  slow: boolean;
  error: Error | null;
  run: () => void;
  dismissSuccess: () => void;
}): JSX.Element {
  const close = (): void => props.step.onClose();
  const settled = createMemo(
    (prev: SettledFace | undefined): SettledFace =>
      props.phase === 'loading'
        ? (prev ?? { phase: 'idle', error: null })
        : { phase: props.phase, error: props.error }
  );
  const face = (): MutationPhase =>
    props.phase === 'loading' && !props.slow ? settled().phase : props.phase;
  return (
    <div
      class="box"
      data-component="MutationStateTransition"
      data-phase={props.phase}
    >
      <MutationPhaseFrame face={face()}>
        <MutationStepFace
          step={props.step}
          labels={props.labels}
          ids={props.ids}
          phase={face()}
          settledError={settled().error}
          close={close}
          run={props.run}
          dismissSuccess={props.dismissSuccess}
        />
      </MutationPhaseFrame>
    </div>
  );
}

export function useMutationStep(props: MutationStepProps): MutationStep {
  const lifecycle = useMutationLifecycle({
    operation: () => props.operation(),
    onError: (error) => props.onError?.(error),
    onPhaseChange: (transition) => props.onPhaseChange?.(transition),
    get successCue() {
      return props.successCue;
    },
    get errorCue() {
      return props.errorCue;
    },
  });
  const dismissSuccess = (): void => {
    props.onClose();
    props.onSuccess?.();
  };
  const slow = useSlowLoading(lifecycle.phase);
  const labels = stepLabels(props);
  const ids = stepIds(props);
  const Body = (): JSX.Element => (
    <MutationStepBody
      step={props}
      labels={labels}
      ids={ids}
      phase={lifecycle.phase()}
      slow={slow()}
      error={lifecycle.error()}
      run={() => void lifecycle.run()}
      dismissSuccess={dismissSuccess}
    />
  );
  return {
    phase: lifecycle.phase,
    title: () =>
      lifecycle.phase() === 'success' && props.successBody !== undefined
        ? props.successTitle
        : props.title,
    close: () =>
      resolveMutationSurfaceClose({
        phase: lifecycle.phase(),
        onClose: props.onClose,
        dismissSuccess,
      }),
    reset: () => lifecycle.reset(),
    Body,
  };
}
