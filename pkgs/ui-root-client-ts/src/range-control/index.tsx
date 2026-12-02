import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { slider } from '@ui-sdk/core/slider';
import { usePrimitive } from '@ui-sdk/solid/primitive';
import { omit } from 'solid-js';
import { useUiCue } from '../theme-context/index';
import styles from './range-control.module.css';

export type RangeControlProps = {
  label: string;
  min: number;
  max: number;
  value: number;
  valueText?: string;
  step?: number;
  disabled?: boolean;
  onInput: (value: number) => void;
  onCommit?: () => void;
  /**
   * `vertical` stands the control upright, `min` at the top, filling the
   * height its row gives it: for a value that moves up and down (a paddle).
   */
  orientation?: 'horizontal' | 'vertical' | undefined;
  /**
   * `vertical` only: drawn as a paddle's lane beside a court, so it reads
   * as the control for that paddle and never as a stray bar: a groove in
   * the court's colours whose thumb is a paddle in this player's colour.
   */
  paddle?: 'player1' | 'player2' | undefined;
  /**
   * With `paddle`: laid over the paddle's half of its court instead of
   * beside it, drawn as nothing but a focus ring around that half. The
   * court is the lane and a finger drags on it; keys and assistive
   * technology still reach this native slider.
   */
  overlay?: boolean | undefined;
  dataSet?: ComponentDataSet;
};

function useSliderCues(props: RangeControlProps): {
  readonly input: (value: number) => void;
  readonly commit: () => void;
} {
  const cue = useUiCue();
  let lastTicked: number | undefined;
  let adjusting = false;
  return {
    input: (value) => {
      if (value !== lastTicked) {
        lastTicked = value;
        adjusting = true;
        cue('tick');
      }
      props.onInput(value);
    },
    commit: () => {
      if (adjusting) {
        adjusting = false;
        cue('commit');
      }
      props.onCommit?.();
    },
  };
}

/** Native keyboard and pointer seeking with the shared control size and palette. */
export function RangeControl(props: RangeControlProps) {
  const { input, commit } = useSliderCues(props);
  const control = usePrimitive(slider, () => ({
    value: props.value,
    min: props.min,
    max: Math.max(props.min, props.max),
    step: props.step ?? 1,
    orientation: props.orientation ?? 'horizontal',
    disabled: props.disabled === true,
    onValueChange: (value) => {
      if (typeof value === 'number') input(value);
    },
    onValueCommit: commit,
  }));
  const native = omit(control.slot('root'), 'role');
  return (
    <input
      {...native}
      class={
        props.orientation === 'vertical'
          ? `box accent-tint bg-transparent cursor-pointer ${styles['vertical']}`
          : `box w-full min-h-11 accent-tint bg-transparent cursor-pointer ${styles['horizontal']}`
      }
      aria-orientation={props.orientation}
      data-paddle={props.orientation === 'vertical' ? props.paddle : undefined}
      data-overlay={
        props.orientation === 'vertical' && props.overlay === true
          ? 'true'
          : undefined
      }
      {...dataAttrs({ component: 'RangeControl', ...props.dataSet })}
      type="range"
      aria-label={props.label}
      aria-valuetext={props.valueText}
      min={props.min}
      max={Math.max(props.min, props.max)}
      value={props.value}
      step={props.step ?? 1}
      disabled={props.disabled}
      onInput={(event) => input(event.currentTarget.valueAsNumber)}
      onChange={commit}
    />
  );
}
