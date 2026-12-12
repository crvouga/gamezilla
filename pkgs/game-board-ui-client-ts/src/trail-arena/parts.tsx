import { t } from '@lingui/core/macro';
import {
  CycleHull,
  TRAIL_PALETTE,
  TrailPattern,
} from '@pkgs/game-ui-client-ts/game-tile/puzzle-art';
import { SvgFinish } from '@pkgs/ui-root-client-ts/create-icon';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';
import { headingRotation, type TrailShape } from './geometry';
import styles from './trail-arena.module.css';
import type {
  TrailArenaProps,
  TrailCrash,
  TrailOverlay,
  TrailRider,
  TrailRiderIndex,
} from './types';

export function trailPatternId(arenaId: string, index: TrailRiderIndex) {
  return `${arenaId}-rider-${index}`;
}

/** Defines the grid and rider trail fills under IDs scoped to this arena. */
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
        <circle class={styles['gridDot']} cx="0.5" cy="0.5" r="0.065" />
      </pattern>
      <pattern
        id={`${props.arenaId}-grid`}
        width="4"
        height="4"
        patternUnits="userSpaceOnUse"
      >
        <rect width="4" height="4" fill={`url(#${props.arenaId}-cells)`} />
        <path class={styles['datum']} d="M0 4V0H4" />
      </pattern>
      <For each={props.indices}>
        {(index) => (
          <TrailPattern
            id={trailPatternId(props.arenaId, index)}
            index={index}
          />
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
        <CycleHull index={props.rider.index} />
      </g>
    </Show>
  );
}

/** The chassis shows the current heading. A detached chevron shows the queued turn. */
export function RiderHead(props: {
  focused: boolean;
  toggle: ((index: TrailRiderIndex) => void) | undefined;
  rider: TrailRider;
  trailCount: number;
  /** How much larger than a cell's measure the head is drawn (a phone's small cells). */
  scale?: number | undefined;
  testId: string;
}): JSX.Element {
  return (
    <g
      class={styles['head']}
      role={props.toggle ? 'button' : undefined}
      tabindex={props.toggle ? 0 : undefined}
      aria-label={props.toggle ? t`Follow ${props.rider.label}` : undefined}
      aria-pressed={
        props.toggle ? (props.focused ? 'true' : 'false') : undefined
      }
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        if (!event.repeat) props.toggle?.(props.rider.index);
      }}
      onClick={(event) => {
        if (event.detail === 0) props.toggle?.(props.rider.index);
      }}
      style={{ '--rider-color': TRAIL_PALETTE.riders[props.rider.index] }}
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
      <Show when={props.toggle}>
        <path
          class={styles['focusBrackets']}
          d="M-1.58-.96v-.62h.62 M.96-1.58h.62v.62 M1.58.96v.62H.96 M-.96 1.58h-.62V.96"
        />
      </Show>
      <Show when={props.rider.controlSlot !== null}>
        <circle class={styles['ring']} r="1.45" />
      </Show>
      <RiderChassis rider={props.rider} />
      <PreviewTurn rider={props.rider} />
      <text class={styles['mark']} dy="0.07" font-size="1.3">
        {props.rider.mark}
      </text>
    </g>
  );
}

function PreviewTurn(props: { rider: TrailRider }) {
  return (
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
        d="M-.78 -1.52L0 -2.26L.78 -1.52L.54 -1.26L0 -1.75L-.54 -1.26Z"
        transform={`rotate(${headingRotation(props.rider.next ?? props.rider.heading)})`}
      />
    </Show>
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
      <circle class={styles['impact']} r="0.85" />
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

const FLAT = { kind: 'linear', x2: '0%', y2: '100%' } as const;

/** The arena's two flat paints: its deck and the wall around it. */
export function TrailMaterial(props: { id: string }): JSX.Element {
  return (
    <>
      <SvgFinish
        id={`${props.id}-deck`}
        tone={TRAIL_PALETTE.deck}
        shape={FLAT}
        stops={[{ at: 0, role: 'tone' }]}
      />
      <SvgFinish
        id={`${props.id}-rim`}
        tone={TRAIL_PALETTE.rim}
        shape={FLAT}
        stops={[{ at: 0, role: 'tone' }]}
      />
    </>
  );
}

function Gate(props: { transform: string; length: number }) {
  return (
    <g transform={props.transform} class={styles['gate']} data-gate="">
      <path d={`M0 .35V0H${props.length}v.35`} />
      <path
        transform={`translate(${props.length / 2} 0)`}
        d="M-1.45 -.32l.45 -.45 .45 .45M.55 -.32l.45 -.45 .45 .45"
      />
    </g>
  );
}

/** Draws the configured barriers and paired edge gates in board coordinates. */
export function CourseMarkers(props: {
  arenaId: string;
  board: TrailArenaProps;
}) {
  const id = () => `${props.arenaId}-barrier`;
  return (
    <>
      <Show when={props.board.barriers}>
        {(blocks) => (
          <>
            <BarrierPattern id={id()} />
            <For each={blocks()}>
              {(block) => (
                <rect
                  data-barrier=""
                  x={block.x}
                  y={block.y}
                  width={block.width}
                  height={block.height}
                  rx=".23"
                  fill={`url(#${id()})`}
                  class={styles['barrier']}
                />
              )}
            </For>
          </>
        )}
      </Show>
      <Show when={props.board.gates}>
        {(g) => (
          <>
            <Gate
              transform={`translate(${g().column} 0)`}
              length={g().length}
            />
            <Gate
              transform={`translate(${g().column} ${props.board.height}) scale(1 -1)`}
              length={g().length}
            />
            <Gate
              transform={`translate(0 ${g().row}) rotate(90) scale(1 -1)`}
              length={g().length}
            />
            <Gate
              transform={`translate(${props.board.width} ${g().row}) rotate(90)`}
              length={g().length}
            />
          </>
        )}
      </Show>
    </>
  );
}

function BarrierPattern(props: { id: string }) {
  return (
    <defs>
      <pattern
        id={props.id}
        width="1.2"
        height="1.2"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <rect width="1.2" height="1.2" fill={TRAIL_PALETTE.rim} />
        <rect
          width=".38"
          height="1.2"
          fill="var(--ui-color-game-light-cycles-muted)"
          opacity=".47"
        />
      </pattern>
    </defs>
  );
}
