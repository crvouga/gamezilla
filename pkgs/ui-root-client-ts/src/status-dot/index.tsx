import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { cssPx } from '@pkgs/ui-root-shared-ts/css-px';
import type { JSX } from '@solidjs/web';

export type StatusDotStatus =
  | 'online'
  | 'offline'
  | 'warning'
  | 'pending'
  | 'unread';

export type StatusDotProps = {
  /** The status the dot paints. Unset when `color` names the dot instead. */
  status?: StatusDotStatus | undefined;
  /**
   * A color that is data, not a role: the participant color that marks one
   * person's arrows and suggestions. Wins over `status`.
   */
  color?: string | undefined;
  /** Diameter: a named step. Defaults to `md` (10). */
  size?: StatusDotSize | StatusDotPixels | undefined;
  /** Accessible name; omitted dots are decorative (`aria-hidden`). */
  label?: string | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

export const STATUS_DOT_SIZES = {
  xs: 6,
  sm: 8,
  md: 10,
  lg: 12,
} as const;

export type StatusDotSize = keyof typeof STATUS_DOT_SIZES;

declare const dotPixelBrand: unique symbol;

export type StatusDotPixels = number & { readonly [dotPixelBrand]: true };

function isStatusDotPixels(value: number): value is StatusDotPixels {
  return Number.isFinite(value);
}

export function statusDotPixels(value: number): StatusDotPixels {
  if (isStatusDotPixels(value)) return value;
  throw new RangeError(`status dot diameter must be finite, got ${value}`);
}

function dotEdge(size: StatusDotProps['size']): number {
  return typeof size === 'number' ? size : STATUS_DOT_SIZES[size ?? 'md'];
}

/**
 * `StatusDot` -- small colored circle indicating a status.
 *
 * @example
 * ```tsx
 * <StatusDot status="online" />
 * <StatusDot status="offline" size="lg" />
 * ```
 */
export function StatusDot(props: StatusDotProps): JSX.Element {
  const size = () => dotEdge(props.size);
  return (
    <span
      class="statusDot inline-block shrink-0 rounded-full"
      {...dataAttrs({
        component: 'StatusDot',
        ...(props.status === undefined ? {} : { status: props.status }),
        ...props.dataSet,
      })}
      style={{
        width: cssPx(size()),
        height: cssPx(size()),
        'background-color': props.color,
      }}
      role={props.label === undefined ? undefined : 'img'}
      aria-label={props.label}
      aria-hidden={props.label === undefined ? 'true' : undefined}
    />
  );
}
