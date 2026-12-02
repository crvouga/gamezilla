import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { cssPx } from '@pkgs/ui-root-shared-ts/css-px';
import type { JSX } from '@solidjs/web';
import { For, Match, Show, Switch } from 'solid-js';
import {
  type AvatarPixels,
  type AvatarSizeName,
  avatarSizePx,
} from '../avatar/index';

export type SkeletonShape = 'text' | 'rect' | 'circle';

export const SKELETON_HEIGHTS = {
  caption: 12,
  text: 16,
  label: 20,
  title: 28,
  control: 44,
  row: 64,
  media: 96,
} as const;

export type SkeletonHeight = keyof typeof SKELETON_HEIGHTS;

declare const skeletonPixelBrand: unique symbol;

export type SkeletonPixels = number & { readonly [skeletonPixelBrand]: true };

function isSkeletonPixels(value: number): value is SkeletonPixels {
  return Number.isFinite(value);
}

export function skeletonPixels(value: number): SkeletonPixels {
  if (isSkeletonPixels(value)) return value;
  throw new RangeError(`skeleton size must be finite, got ${value}`);
}

export type SkeletonProps = {
  width?: `${number}%` | SkeletonPixels | undefined;
  height?: SkeletonHeight | SkeletonPixels | undefined;
  /** A square or round placeholder on the avatar scale; wins over width and height. */
  size?: AvatarSizeName | AvatarPixels | undefined;
  /** Corner treatment. Defaults to `text`. */
  shape?: SkeletonShape | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

const SHAPE_CLASS: Record<SkeletonShape, string> = {
  text: 'rounded-sm',
  rect: 'rounded-control',
  circle: 'rounded-full',
};

function heightEdge(height: SkeletonProps['height']): number {
  return typeof height === 'number'
    ? height
    : SKELETON_HEIGHTS[height ?? 'text'];
}

/**
 * `Skeleton` -- loading placeholder in the shape of the content it stands
 * for: a `surface-muted` block with a subtle 1.2s opacity pulse (`.skeleton`
 * in `hosts.css`) that stops under reduced motion. The radius comes from
 * `shape`, never a length: `text` lines (`rounded-sm`), `rect` media and
 * cards (`rounded-control`), `circle` avatars (`rounded-full`).
 *
 * `SkeletonContent` draws the four content shapes a screen waits on, so a
 * loading list looks like the list it becomes:
 *   - `rows`       -- a panel of two-line rows (settings, records).
 *   - `avatarText` -- a panel of rows led by an avatar (people, inboxes).
 *   - `tiles`      -- a two-column grid of square tiles (games, packs).
 *   - `board`      -- a square board between two player bars (a game).
 *
 * The placeholders are hidden from assistive technology; the group is one
 * polite `status` named "Loading" (or `label`). `LoadingState` (the Spinner)
 * stays the wait for work with no known shape.
 *
 * @example
 * ```tsx
 * <Skeleton width="60%" height="label" />
 * <Skeleton size="lg" shape="circle" />
 * <SkeletonContent variant="avatarText" count={4} />
 * ```
 */
export function Skeleton(props: SkeletonProps): JSX.Element {
  return (
    <div
      class={[
        'box skeleton shrink-0 overflow-hidden bg-surface-muted',
        { [SHAPE_CLASS[props.shape ?? 'text']]: true },
      ]}
      {...dataAttrs({
        component: 'Skeleton',
        shape: props.shape ?? 'text',
        ...props.dataSet,
      })}
      style={{
        width: cssPx(
          props.size === undefined
            ? (props.width ?? '100%')
            : avatarSizePx(props.size)
        ),
        height: cssPx(
          props.size === undefined
            ? heightEdge(props.height)
            : avatarSizePx(props.size)
        ),
      }}
      aria-hidden="true"
    />
  );
}

export type SkeletonContentVariant = 'rows' | 'avatarText' | 'tiles' | 'board';

export type SkeletonCount = 1 | 2 | 3 | 4 | 5 | 6;

export type SkeletonContentProps = {
  variant: SkeletonContentVariant;
  /** Rows (`rows`, `avatarText`) or tiles (`tiles`). Default 3 rows, 4 tiles. */
  count?: SkeletonCount | undefined;
  /** Announced while waiting. Defaults to "Loading". */
  label?: string | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

const DEFAULT_COUNT: Record<SkeletonContentVariant, SkeletonCount> = {
  rows: 3,
  avatarText: 3,
  tiles: 4,
  board: 1,
};

const TITLE_WIDTHS = ['60%', '45%', '70%'] as const;
const AVATAR_SIZE = 'md';
const PLAYER_AVATAR_SIZE = 'sm';

function indices(count: number): readonly number[] {
  return Array.from({ length: count }, (_, index) => index);
}

function SkeletonLines(props: { index: number }): JSX.Element {
  return (
    <div class="box flex-1 min-w-0 gap-2">
      <Skeleton
        width={TITLE_WIDTHS[props.index % TITLE_WIDTHS.length]}
        height="text"
      />
      <Skeleton width="35%" height="caption" />
    </div>
  );
}

function SkeletonRows(props: { count: number; avatar: boolean }): JSX.Element {
  return (
    <div class="panel" data-slot="rows">
      <For each={indices(props.count)}>
        {(index) => (
          <div class="box panelItem flex-row items-center gap-3 min-h-14 px-4 py-3">
            <Show when={props.avatar}>
              <Skeleton size={AVATAR_SIZE} shape="circle" />
            </Show>
            <SkeletonLines index={index} />
          </div>
        )}
      </For>
    </div>
  );
}

function SkeletonTiles(props: { count: number }): JSX.Element {
  return (
    <div class="grid grid-cols-2 gap-3" data-slot="tiles">
      <For each={indices(props.count)}>
        {() => (
          <div class="box gap-2">
            <div class="box skeleton aspect-square w-full rounded-card bg-surface-muted" />
            <Skeleton width="60%" height="text" />
          </div>
        )}
      </For>
    </div>
  );
}

function SkeletonPlayerBar(): JSX.Element {
  return (
    <div class="box flex-row items-center gap-3">
      <Skeleton size={PLAYER_AVATAR_SIZE} shape="circle" />
      <Skeleton width="40%" height="text" />
    </div>
  );
}

function SkeletonBoard(): JSX.Element {
  return (
    <div class="box gap-3" data-slot="board">
      <SkeletonPlayerBar />
      <div class="box skeleton aspect-square w-full rounded-card bg-surface-muted" />
      <SkeletonPlayerBar />
    </div>
  );
}

/** A loading placeholder shaped like rows, people, tiles or a game board. */
export function SkeletonContent(props: SkeletonContentProps): JSX.Element {
  const { t } = useLingui();
  const count = (): number => props.count ?? DEFAULT_COUNT[props.variant];
  return (
    <div
      class="box w-full min-w-0"
      role="status"
      aria-busy="true"
      aria-label={props.label ?? t`Loading`}
      {...dataAttrs({
        component: 'SkeletonContent',
        variant: props.variant,
        ...props.dataSet,
      })}
    >
      <div class="box w-full min-w-0" aria-hidden="true">
        <Switch>
          <Match when={props.variant === 'rows'}>
            <SkeletonRows count={count()} avatar={false} />
          </Match>
          <Match when={props.variant === 'avatarText'}>
            <SkeletonRows count={count()} avatar />
          </Match>
          <Match when={props.variant === 'tiles'}>
            <SkeletonTiles count={count()} />
          </Match>
          <Match when={props.variant === 'board'}>
            <SkeletonBoard />
          </Match>
        </Switch>
      </div>
    </div>
  );
}
