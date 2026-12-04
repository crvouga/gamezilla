import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import {
  ACTIVITY_PETAL_SHAPES,
  ACTIVITY_VIEWBOX,
  petalTransform,
} from '@pkgs/ui-root-shared-ts/activity-indicator';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { ColorTone } from '@pkgs/ui-root-shared-ts/token-names';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { spaced } from '../layout-classes';
import {
  quietActivityAtMount,
  useSharedSpinnerDelay,
} from '../spinner-context/index';
import { toneClass } from '../text-classes';
import styles from './spinner.module.css';

export type SpinnerSize = 'sm' | 'md' | 'lg';

export type SpinnerColor = Exclude<ColorTone, 'inherit'> | 'current';

export type SpinnerProps = {
  /** Default `md` (24px). */
  size?: SpinnerSize | undefined;
  /** Default `tint`. */
  color?: SpinnerColor | undefined;
  /** Accessible name. Defaults to a localized "Loading…". */
  label?: string | undefined;
  /**
   * Hide from assistive tech. Use inside controls that already announce
   * busy-ness (`aria-busy` buttons) so the spinner does not pollute the name.
   */
  decorative?: boolean | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

const SIZE: Readonly<Record<SpinnerSize, string>> = {
  sm: 'size-4',
  md: 'size-6',
  lg: 'size-10',
};

export const SPINNER_PX: Readonly<Record<SpinnerSize, number>> = {
  sm: 16,
  md: 24,
  lg: 40,
};

function colorClass(color: SpinnerColor): string {
  return color === 'current' ? '' : toneClass(color);
}

function SpinnerPetals(): JSX.Element {
  const delay = useSharedSpinnerDelay();
  return (
    <svg
      class={`${styles['petals']} size-full`}
      viewBox={ACTIVITY_VIEWBOX}
      fill="currentColor"
      aria-hidden="true"
      style={delay === undefined ? undefined : { 'animation-delay': delay }}
    >
      <For each={ACTIVITY_PETAL_SHAPES}>
        {(petal) => (
          <rect
            x={petal.x}
            y={petal.y}
            width={petal.width}
            height={petal.height}
            rx={petal.radius}
            transform={petalTransform(petal)}
            opacity={petal.opacity}
          />
        )}
      </For>
    </svg>
  );
}

function spinnerClass(
  decorative: boolean,
  size: SpinnerSize,
  color: SpinnerColor
): string {
  return spaced([
    'box items-center justify-center rounded-full',
    decorative ? '' : 'loadingReveal',
    styles['socket'] ?? '',
    SIZE[size],
    colorClass(color),
  ]);
}

function spinnerAccessibility(
  decorative: boolean,
  label: string
): JSX.HTMLAttributes<HTMLSpanElement> {
  if (decorative) return { 'aria-hidden': 'true' };
  return { role: 'status', 'aria-label': label, 'aria-live': 'polite' };
}

/**
 * `Spinner` -- the one activity indicator: a recessed activity dial with eight short ticks
 * that advance in discrete steps once per second. Every loading
 * indicator in the product is this component: `Button`'s loading face,
 * `LoadingState` and the FAB.
 *
 * - `size`: `sm` (16, inside controls and rows), `md` (24, default, inline
 *   in a section), `lg` (40, alone on a whole screen).
 * - `color`: a text tone; defaults to `tint`. `current` takes the
 *   surrounding text color (inside a filled button).
 * - `label`: the accessible name ("Loading…" when unset). `decorative`
 *   hides it from assistive tech where the host already says it is busy.
 *
 * A standalone spinner stays invisible until it has outlasted the reveal
 * delay (`loadingReveal`), so a wait the device answers at once never
 * flashes; a `decorative` one sits in a control that owns its own timing.
 * Under `prefers-reduced-motion` the ring holds still. Mount under a
 * {@link SpinnerProvider} to keep the phase continuous when sibling loading
 * states swap.
 *
 * @example
 * ```tsx
 * <Spinner />
 * <Spinner label={t`Loading puzzles`} />
 * <Spinner size="sm" color="current" decorative />
 * ```
 */
export function Spinner(props: SpinnerProps): JSX.Element {
  const { t } = useLingui();
  const quiet = quietActivityAtMount();
  const label = (): string => props.label ?? t`Loading…`;
  return (
    <Show
      when={!quiet}
      fallback={
        <Show when={props.decorative !== true}>
          <span role="status" class="text textCaption">
            {label()}
          </span>
        </Show>
      }
    >
      <span
        class={spinnerClass(
          props.decorative === true,
          props.size ?? 'md',
          props.color ?? 'tint'
        )}
        {...dataAttrs({
          component: 'Spinner',
          size: props.size ?? 'md',
          ...props.dataSet,
        })}
        data-activity-indicator=""
        {...spinnerAccessibility(props.decorative === true, label())}
      >
        <SpinnerPetals />
      </span>
    </Show>
  );
}
