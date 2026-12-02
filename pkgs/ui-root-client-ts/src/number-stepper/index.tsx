import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import {
  createNumberInputController,
  NumberInput,
  NumberInputDecrement,
  NumberInputIncrement,
} from '@ui-sdk/solid/number-input';
import { createUniqueId, Show } from 'solid-js';

export type NumberStepperProps = {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number | undefined;
  disabled?: boolean | undefined;
  /** Id of a line that explains the value (its range, why it is not allowed). */
  'aria-describedby'?: string | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

export function stepValue(
  value: number,
  delta: number,
  min: number,
  max: number
): number {
  return Math.min(max, Math.max(min, value + delta));
}

export function stepperBound(
  value: number,
  min: number,
  max: number
): 'min' | 'max' | null {
  if (value <= min) return 'min';
  if (value >= max) return 'max';
  return null;
}

export function stepperPartTestId(
  testId: string | undefined,
  part: 'decrease' | 'increase' | 'value'
): string | undefined {
  return testId === undefined ? undefined : `${testId}-${part}`;
}

export function describedByIds(
  ...ids: readonly (string | undefined)[]
): string | undefined {
  const present = ids.filter((id): id is string => id !== undefined);
  return present.length === 0 ? undefined : present.join(' ');
}

function StepperGlyph(props: { plus: boolean }): JSX.Element {
  return (
    <svg class="size-5" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d={props.plus ? 'M4 10 H16 M10 4 V16' : 'M4 10 H16'}
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
      />
    </svg>
  );
}

function StepperButton(props: {
  controlId: string;
  disabled: boolean;
  'aria-label': string;
  'aria-describedby': string | undefined;
  plus: boolean;
  testId: string | undefined;
}): JSX.Element {
  const Step = dynamic(() =>
    props.plus ? NumberInputIncrement : NumberInputDecrement
  );
  return (
    <Step
      render={(part) => <button {...part} aria-controls={props.controlId} />}
      class={[
        'clickable clickableTint size-11 shrink-0 items-center justify-center rounded-full border border-outline text-text',
        { 'opacity-disabled cursor-not-allowed': props.disabled },
      ]}
      data-component="NumberStepperButton"
      data-testid={props.testId}
      type="button"
      disabled={props.disabled}
      aria-label={props['aria-label']}
      aria-describedby={props['aria-describedby']}
      tabindex={-1}
    >
      <StepperGlyph plus={props.plus} />
    </Step>
  );
}

function onSpinKeyDown(
  event: KeyboardEvent,
  step: (delta: number) => void,
  jump: (bound: 'min' | 'max') => void,
  size: number
): void {
  const moves: Record<string, () => void> = {
    ArrowUp: () => step(size),
    ArrowRight: () => step(size),
    ArrowDown: () => step(-size),
    ArrowLeft: () => step(-size),
    Home: () => jump('min'),
    End: () => jump('max'),
  };
  const move = moves[event.key];
  if (move === undefined) return;
  event.preventDefault();
  move();
}

function StepperValue(props: {
  controlId: string;
  label: string;
  value: number;
  min: number;
  max: number;
  testId: string | undefined;
  describedBy: string | undefined;
  disabled: boolean;
  onKeyDown: (event: KeyboardEvent) => void;
}): JSX.Element {
  return (
    <div
      class="text textStat min-w-12 text-center"
      role="spinbutton"
      id={props.controlId}
      data-testid={props.testId}
      tabindex={props.disabled ? -1 : 0}
      aria-label={props.label}
      aria-valuenow={props.value}
      aria-valuemin={props.min}
      aria-valuemax={props.max}
      aria-describedby={props.describedBy}
      aria-disabled={props.disabled ? 'true' : undefined}
      onKeyDown={(event) => props.onKeyDown(event)}
    >
      {String(props.value)}
    </div>
  );
}

function useStepperModel(props: NumberStepperProps) {
  const { t } = useLingui();
  const step = (): number => props.step ?? 1;
  const off = (): boolean => props.disabled === true;
  const bound = () =>
    off() ? null : stepperBound(props.value, props.min, props.max);
  const reason = (): string | undefined => {
    const at = bound();
    if (at === 'min') return t`${props.label} is at its minimum, ${props.min}`;
    if (at === 'max') return t`${props.label} is at its maximum, ${props.max}`;
    return undefined;
  };
  return { step, off, bound, reason };
}

type StepperController = ReturnType<typeof createNumberInputController>;

function stepperKeyDown(
  event: KeyboardEvent,
  stepper: NumberStepperProps,
  controller: StepperController,
  size: number
): void {
  onSpinKeyDown(
    event,
    (delta) => controller.setValue(stepper.value + delta),
    (at) => controller.setValue(stepper[at]),
    size
  );
}

type StepperRowProps = {
  stepper: NumberStepperProps;
  controlId: string;
  reasonId: string;
  controller: StepperController;
  off: boolean;
  bound: 'min' | 'max' | null;
  step: number;
};

function StepperRow(props: StepperRowProps): JSX.Element {
  const { t } = useLingui();
  const describedBy = (at: 'min' | 'max'): string | undefined =>
    props.bound === at ? props.reasonId : undefined;
  const testId = (part: 'decrease' | 'increase' | 'value') =>
    stepperPartTestId(props.stepper.dataSet?.['testid'], part);
  return (
    <div class="box flex-row items-center gap-2">
      <StepperButton
        controlId={props.controlId}
        disabled={props.off || props.stepper.value <= props.stepper.min}
        aria-label={t`Decrease ${props.stepper.label}`}
        aria-describedby={describedBy('min')}
        plus={false}
        testId={testId('decrease')}
      />
      <StepperValue
        controlId={props.controlId}
        label={props.stepper.label}
        value={props.stepper.value}
        min={props.stepper.min}
        max={props.stepper.max}
        testId={testId('value')}
        describedBy={describedByIds(
          props.bound === null ? undefined : props.reasonId,
          props.stepper['aria-describedby']
        )}
        disabled={props.off}
        onKeyDown={(event) =>
          stepperKeyDown(event, props.stepper, props.controller, props.step)
        }
      />
      <StepperButton
        controlId={props.controlId}
        disabled={props.off || props.stepper.value >= props.stepper.max}
        aria-label={t`Increase ${props.stepper.label}`}
        aria-describedby={describedBy('max')}
        plus
        testId={testId('increase')}
      />
    </div>
  );
}

/**
 * `NumberStepper` -- a labeled count with minus / plus controls (a player
 * count, a board size, a rating).
 *
 * - The value is the `stat` type style (Nunito Sans, tabular figures), in a
 *   `role="spinbutton"` cell with `aria-valuenow` / `min` / `max`. It is the
 *   one tab stop: the arrow keys step it, Home and End jump to the bounds.
 * - Minus and plus are 44px round secondary controls (transparent, the 3:1
 *   `outline` edge, ink glyph) with the hover / press tint. They stay out of
 *   the tab order (the spinbutton is the keyboard path) but are named and
 *   reachable by touch screen readers.
 * - At a bound the control that would pass it is disabled, and the reason
 *   ("Players is at its minimum, 2") is announced with it and with the value.
 * - `disabled` fades the whole stepper and blocks every input.
 */
export function NumberStepper(props: NumberStepperProps): JSX.Element {
  const model = useStepperModel(props);
  const controller = createNumberInputController();
  const controlId = `stepper-value-${createUniqueId()}`;
  const reasonId = `stepper-bound-${createUniqueId()}`;
  return (
    <NumberInput
      value={props.value}
      step={props.step ?? 1}
      min={props.min}
      max={props.max}
      aria-label={props.label}
      disabled={model.off()}
      controller={controller}
      onValueChange={(value, details) => {
        if (model.off()) details.cancel();
        else if (value !== null) props.onChange(value);
      }}
      class={[
        'box flex-row items-center justify-between gap-3 py-1',
        { 'opacity-disabled': model.off() },
      ]}
      {...dataAttrs({ component: 'NumberStepper', ...props.dataSet })}
    >
      <span class="text textLabel flex-1">{props.label}</span>
      <StepperRow
        stepper={props}
        controlId={controlId}
        reasonId={reasonId}
        controller={controller}
        off={model.off()}
        bound={model.bound()}
        step={model.step()}
      />
      <Show when={model.reason()}>
        {(reason) => (
          <span class="sr-only" id={reasonId}>
            {reason()}
          </span>
        )}
      </Show>
    </NumberInput>
  );
}
