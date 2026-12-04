import {
  IconFrame,
  IconRim,
  IconWell,
  SCRIM,
} from '@pkgs/game-ui-client-ts/game-tile/board-art';
import { SvgFinish } from '@pkgs/ui-root-client-ts/create-icon';
import type { JSX } from '@solidjs/web';
import { createMemo, createUniqueId, For, Match, Show, Switch } from 'solid-js';
import { headingRotation, type TrailShape } from '../trail-arena-geometry';
import type {
  TrailCrash,
  TrailOverlay,
  TrailRider,
  TrailRiderIndex,
} from '../trail-arena-types';
import styles from './trail-arena.module.css';

export function trailPatternId(arenaId: string, index: TrailRiderIndex) {
  return `${arenaId}-rider-${index}`;
}

function RiderTile(props: { index: TrailRiderIndex }): JSX.Element {
  return (
    <Switch>
      <Match when={props.index === 0}>
        <rect class={styles['ink']} width="1" height="1" />
      </Match>
      <Match when={props.index === 1}>
        <rect class={styles['wash']} width="1" height="1" />
        <path
          class={styles['stripe']}
          d="M-0.25 0.25L0.25 -0.25M0 1L1 0M0.75 1.25L1.25 0.75"
        />
      </Match>
      <Match when={props.index === 2}>
        <rect class={styles['wash']} width="1" height="1" />
        <circle class={styles['ink']} cx="0.5" cy="0.5" r="0.3" />
      </Match>
      <Match when={props.index === 3}>
        <rect class={styles['wash']} width="1" height="1" />
        <rect
          class={styles['outline']}
          x="0.14"
          y="0.14"
          width="0.72"
          height="0.72"
        />
        <rect
          class={styles['ink']}
          x="0.38"
          y="0.38"
          width="0.24"
          height="0.24"
        />
      </Match>
    </Switch>
  );
}

/** Distinguish riders’ trails with solid, striped, dotted and double-outlined tiles on the cell grid. */
export function ArenaPatterns(props: {
  arenaId: string;
  indices: readonly TrailRiderIndex[];
}): JSX.Element {
  return (
    <defs>
      <TrailMaterial id={props.arenaId} />
      <pattern
        id={`${props.arenaId}-cells`}
        width="1"
        height="1"
        patternUnits="userSpaceOnUse"
      >
        <circle class={styles['gridDot']} cx="0.5" cy="0.5" r="0.09" />
      </pattern>
      <pattern
        id={`${props.arenaId}-grid`}
        width="4"
        height="4"
        patternUnits="userSpaceOnUse"
      >
        <rect width="4" height="4" fill={`url(#${props.arenaId}-cells)`} />
        <path class={styles['datum']} d="M0.5 0.2v0.6M0.2 0.5h0.6" />
      </pattern>
      <For each={props.indices}>
        {(index) => (
          <pattern
            id={trailPatternId(props.arenaId, index)}
            data-rider={index}
            width="1"
            height="1"
            patternUnits="userSpaceOnUse"
          >
            <RiderTile index={index} />
            <rect width="1" height="1" fill={`url(#${props.arenaId}-bevel)`} />
          </pattern>
        )}
      </For>
    </defs>
  );
}

/** A rider's whole trail as one path; its geometry string is memoised so an unchanged trail never touches the DOM. */
export function TrailPath(props: {
  arenaId: string;
  index: TrailRiderIndex;
  shape: () => TrailShape | undefined;
  testId: string;
}): JSX.Element {
  const d = createMemo(() => props.shape()?.d ?? '');
  const count = createMemo(() => props.shape()?.count ?? 0);
  return (
    <path
      class={styles['trail']}
      data-rider={props.index}
      data-testid={`${props.testId}-trail-${props.index}`}
      data-trail-count={count()}
      fill={`url(#${trailPatternId(props.arenaId, props.index)})`}
      d={d() === '' ? undefined : d()}
    />
  );
}

function RiderChassis(props: { rider: TrailRider }): JSX.Element {
  return (
    <Show
      when={props.rider.alive}
      fallback={<circle class={styles['disc']} r="1" />}
    >
      <g transform={`rotate(${headingRotation(props.rider.heading)})`}>
        <path
          class={styles['chassis']}
          d="M0 -1.6L0.62 -1.02Q0.86 -0.8 0.86 -0.42V0.35L1.04 0.65V1.08H0.52L0.34 0.85H-0.34L-0.52 1.08H-1.04V0.65L-0.86 0.35V-0.42Q-0.86 -0.8 -0.62 -1.02Z"
        />
        <path class={styles['visor']} d="M-0.42 -0.85L0 -1.22L0.42 -0.85" />
      </g>
    </Show>
  );
}

/** The chassis shows the current heading. A detached chevron shows the queued turn. */
export function RiderHead(props: {
  rider: TrailRider;
  trailCount: number;
  /** How much larger than a cell's measure the head is drawn (a phone's small cells). */
  scale?: number | undefined;
  testId: string;
}): JSX.Element {
  return (
    <g
      class={styles['head']}
      data-rider={props.rider.index}
      data-testid={`${props.testId}-rider-${props.rider.index}`}
      data-x={props.rider.x}
      data-y={props.rider.y}
      data-heading={props.rider.heading}
      data-next={props.rider.next ?? props.rider.heading}
      data-alive={String(props.rider.alive)}
      data-controlled={String(props.rider.controlSlot !== null)}
      data-mark={props.rider.mark}
      data-trail-count={props.trailCount}
      data-scale={props.scale ?? 1}
      transform={`translate(${props.rider.x + 0.5} ${props.rider.y + 0.5}) scale(${props.scale ?? 1})`}
    >
      <title>{props.rider.label}</title>
      <Show when={props.rider.controlSlot !== null}>
        <circle class={styles['ring']} r="1.45" />
      </Show>
      <RiderChassis rider={props.rider} />
      <Show when={props.rider.alive}>
        <path
          class={styles['crown']}
          d="M-0.56 -0.35A0.66 0.66 0 0 1 0.28 -0.6"
        />
      </Show>
      <Show
        when={
          props.rider.alive &&
          props.rider.next !== undefined &&
          props.rider.next !== props.rider.heading
        }
      >
        <path
          class={styles['next']}
          data-turn-preview={props.rider.next}
          d="M-0.62 -1.12L0 -1.76L0.62 -1.12L0.44 -0.96L0 -1.4L-0.44 -0.96Z"
          transform={`rotate(${headingRotation(props.rider.next ?? props.rider.heading)})`}
        />
      </Show>
      <text class={styles['mark']} dy="0.07" font-size="1.3">
        {props.rider.mark}
      </text>
    </g>
  );
}

export const CRASH_BADGE_OFFSET = 1.05;

/**
 * Where a rider crashed: a small red diamond with a cross at the head's
 * upper right, drawn above every head. It never covers the rider's letter,
 * so who crashed still reads in a dense field of trails.
 */
export function CrashMarker(props: {
  crash: TrailCrash;
  scale?: number | undefined;
  testId: string;
}): JSX.Element {
  const scale = () => props.scale ?? 1;
  const offset = () => CRASH_BADGE_OFFSET * scale();
  return (
    <g
      data-rider={props.crash.index}
      data-testid={`${props.testId}-crash-${props.crash.index}`}
      data-x={props.crash.x}
      data-y={props.crash.y}
      data-offset={offset()}
      transform={`translate(${props.crash.x + 0.5 + offset()} ${props.crash.y + 0.5 - offset()}) scale(${scale()})`}
    >
      <path class={styles['crashBadge']} d="M0 -0.74L0.74 0L0 0.74L-0.74 0Z" />
      <path
        class={styles['crashCross']}
        d="M-0.24 -0.24L0.24 0.24M0.24 -0.24L-0.24 0.24"
      />
    </g>
  );
}

/** The centred banner, inside a live region that stays mounted so each change is announced. */
export function ArenaOverlay(props: {
  overlay: TrailOverlay | undefined;
  testId: string;
}): JSX.Element {
  return (
    <div
      class={styles['overlay']}
      role="status"
      aria-live="polite"
      data-testid={`${props.testId}-overlay`}
      data-open={String(props.overlay !== undefined)}
    >
      <Show when={props.overlay}>
        {(overlay) => (
          <div class={styles['banner']}>
            <span class={styles['title']}>{overlay().title}</span>
            <Show when={overlay().detail}>
              {(detail) => <span class={styles['detail']}>{detail()}</span>}
            </Show>
          </div>
        )}
      </Show>
    </div>
  );
}

function BevelFinish(props: { id: string }): JSX.Element {
  return (
    <SvgFinish
      id={props.id}
      tone="transparent"
      shape={{ kind: 'linear', x2: '0%', y2: '100%' }}
      stops={[
        {
          at: 0,
          role: 'lit',
          color: 'var(--ui-color-game-light-cycles-ink)',
          opacity: 0.2,
        },
        {
          at: 0.32,
          role: 'lit',
          color: 'var(--ui-color-game-light-cycles-ink)',
          opacity: 0,
        },
        {
          at: 0.7,
          role: 'shade',
          color: 'var(--ui-color-game-light-cycles-canvas)',
          opacity: 0,
        },
        {
          at: 1,
          role: 'shade',
          color: 'var(--ui-color-game-light-cycles-canvas)',
          opacity: 0.64,
        },
      ]}
    />
  );
}

/** Shared smoked-cyan deck, machined rim and bevel for the arena. */
export function TrailMaterial(props: { id: string }): JSX.Element {
  return (
    <>
      <SvgFinish
        id={`${props.id}-deck`}
        tone="var(--ui-color-game-light-cycles-canvas)"
        shape={{ kind: 'linear', x2: '85%', y2: '100%' }}
        stops={[
          {
            at: 0,
            role: 'lit',
            color: 'var(--ui-color-game-light-cycles-surface)',
          },
          { at: 0.48, role: 'tone' },
          { at: 1, role: 'tone' },
        ]}
      />
      <SvgFinish
        id={`${props.id}-rim`}
        tone="var(--ui-color-game-light-cycles-canvas)"
        shape={{ kind: 'linear', x2: '70%', y2: '100%' }}
        stops={[
          {
            at: 0,
            role: 'lit',
            color: 'var(--ui-color-game-light-cycles-muted)',
          },
          {
            at: 0.18,
            role: 'lit',
            color: 'var(--ui-color-game-light-cycles-surface)',
          },
          { at: 0.52, role: 'tone' },
          {
            at: 1,
            role: 'lit',
            color: 'var(--ui-color-game-light-cycles-surface)',
          },
        ]}
      />
      <BevelFinish id={`${props.id}-bevel`} />
    </>
  );
}

const ARENA = 'var(--ui-color-game-light-cycles-canvas)';
const COMET = 'var(--ui-color-game-light-cycles-accent)';
const EMBER = 'var(--ui-color-game-light-cycles-one)';
const CYCLE = 'M0 -4L2.7 -1V2.4H-2.7V-1Z';

function CycleIcon(props: { transform: string; fill: string }): JSX.Element {
  return (
    <g transform={props.transform}>
      <path
        d={CYCLE}
        fill={props.fill}
        stroke={ARENA}
        stroke-width=".9"
        stroke-linejoin="round"
      />
      <path
        d="M-1 -.5L0 -1.5L1 -.5"
        fill="none"
        stroke={ARENA}
        stroke-width=".8"
        stroke-linecap="round"
      />
    </g>
  );
}

/** Two cycles turning across the dark cyan arena, one trail solid and one striped, composed for an app icon. */
export function TrailIcon(): JSX.Element {
  const id = `trail-icon-${createUniqueId()}`;
  return (
    <>
      <defs>
        <pattern
          id={`${id}-grid`}
          width="4"
          height="4"
          x="2.5"
          y="2.5"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M0 4V0H4"
            fill="none"
            stroke="var(--ui-color-game-light-cycles-surface)"
            stroke-width=".25"
          />
        </pattern>
        <pattern
          id={`${id}-stripe`}
          width="3"
          height="3"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="3" height="3" fill={EMBER} />
          <path
            d="M0 0V3"
            stroke={ARENA}
            stroke-width=".9"
            stroke-opacity=".6"
          />
        </pattern>
      </defs>
      <IconFrame fill="var(--ui-color-game-light-cycles-surface)" />
      <IconWell fill={ARENA} />
      <IconWell fill={`url(#${id}-grid)`} />
      <g fill="none" stroke-linejoin="round" stroke-linecap="square">
        <path
          d="M9 31V18H19V10M31 8V24H25V31"
          stroke={SCRIM}
          stroke-opacity=".4"
          stroke-width="4"
        />
        <path d="M9 30V17H19V9" stroke={COMET} stroke-width="3" />
        <path
          d="M31 9V23H25V30"
          stroke={`url(#${id}-stripe)`}
          stroke-width="3"
        />
      </g>
      <CycleIcon transform="translate(19 9)" fill={COMET} />
      <CycleIcon transform="translate(25 30) rotate(180)" fill={EMBER} />
      <IconRim />
    </>
  );
}
