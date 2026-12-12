import { t } from '@lingui/core/macro';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, createUniqueId, For, Show } from 'solid-js';
import {
  ArenaSurface,
  controlledSlots,
  trailArenaInput,
} from '../trail-arena-input';
import {
  type ArenaCamera,
  FIT,
  FOLLOW_ZOOM,
  followAxis,
  inspectionCamera,
  trailShapes,
} from './geometry';
import {
  ArenaOverlay,
  ArenaPatterns,
  CourseMarkers,
  CrashMarker,
  RiderHead,
  TrailPath,
} from './parts';
import styles from './trail-arena.module.css';
import {
  TRAIL_RIDER_INDICES,
  type TrailArenaProps,
  type TrailRiderIndex,
} from './types';

export type {
  TrailArenaProps,
  TrailCrash,
  TrailHeading,
  TrailOverlay,
  TrailRider,
  TrailRiderIndex,
  TrailSlot,
} from './types';

const WALL_ROOM = 0.3;

export const LARGE_HEAD_SCALE = 1.4;

function groundRoom(board: TrailArenaProps): number {
  const scale = board.heads === 'large' ? LARGE_HEAD_SCALE : 1;
  return Math.round((1.6 * scale - 0.4) * 100) / 100;
}

function wallRoom(board: TrailArenaProps) {
  return Math.round((groundRoom(board) + WALL_ROOM) * 100) / 100;
}

function arenaShape(width: number, height: number, room: number) {
  return {
    '--arena-fit': String((width + 2 * room) / (height + 2 * room)),
  } satisfies JSX.CSSProperties;
}

/**
 * A grid arena of light trails. Coordinates are cells: the viewBox is fixed
 * by the grid size, so resizing scales the drawing and never moves a cell.
 * Each rider index has its own colour token and its own trail pattern;
 * every trail is one merged path, so the cost follows the riders, not the cells.
 */
export function TrailArena(props: TrailArenaProps): JSX.Element {
  const arenaId = `trail-arena-${createUniqueId()}`;
  const [camera, setCamera] = createSignal(FIT);
  const controller = inspectionCamera(setCamera);
  const follow = riderCamera(props);
  const origin = followOrigin(props, follow);
  const input = trailArenaInput(props, {
    controller,
    view: () => origin() ?? camera(),
    followed: () => follow.rider()?.index,
    select: follow.select,
  });
  const interactive = () => props.enabled && controlledSlots(props) > 0;
  return (
    <ArenaSurface
      enabled={props.enabled}
      riders={props.riders}
      onDirection={props.onDirection}
      class={styles['arena']}
      data-game-surface="light-cycles"
      style={arenaShape(props.width, props.height, wallRoom(props))}
      data-interactive={String(interactive())}
      data-dimmed={String(props.dimmed === true)}
      data-zoom={zoomOf(follow, camera())}
      data-round={props.round}
      data-follow={follow.rider()?.index ?? 'arena'}
      data-width={props.width}
      data-height={props.height}
      data-rider-count={props.riders.length}
      data-board-sizing="width"
      data-board-drawing
      {...dataAttrs({ component: 'TrailArena', testid: props.testId })}
      role="application"
      aria-label={props.label}
      aria-describedby={
        props.round === undefined
          ? props.instructionsId
          : `${props.instructionsId} ${arenaId}-help`
      }
      tabindex={interactive() || props.round !== undefined ? 0 : -1}
      onKeyDown={input.keyDown}
      onPointerDown={input.pointerDown}
      onPointerMove={input.pointerMove}
      onPointerUp={input.pointerUp}
      onPointerCancel={input.pointerUp}
      onLostPointerCapture={input.pointerUp}
      onBlur={input.clear}
    >
      <Drawing
        board={props}
        arenaId={arenaId}
        follow={follow}
        input={input}
        camera={camera}
        origin={origin}
      />
    </ArenaSurface>
  );
}

function Drawing(props: {
  board: TrailArenaProps;
  arenaId: string;
  follow: RiderCamera;
  input: ReturnType<typeof trailArenaInput>;
  camera: () => ArenaCamera;
  origin: ReturnType<typeof followOrigin>;
}) {
  return (
    <>
      <svg
        ref={props.input.bind}
        class={styles['drawing']}
        data-testid={`${props.board.testId}-drawing`}
        viewBox={arenaBox(
          props.board,
          props.follow.rider() ? FIT : props.camera()
        )}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden={props.board.round === undefined ? 'true' : undefined}
      >
        <g
          data-follow-field={props.origin() ? '' : undefined}
          class={
            props.origin()?.jump === false
              ? styles['followingField']
              : undefined
          }
          style={{ transform: props.origin()?.transform }}
        >
          <ArenaField
            board={props.board}
            arenaId={props.arenaId}
            followed={props.follow.rider()?.index}
            toggle={props.input.toggle}
          />
        </g>
      </svg>
      <Show when={props.board.round !== undefined}>
        <VisuallyHidden id={`${props.arenaId}-help`}>
          {t`Tap a rider or press Enter on it to toggle follow. Plus and minus zoom, Shift and arrows pan, Home fits the arena.`}
        </VisuallyHidden>
        <SpokenTurns board={props.board} />
      </Show>
      <TouchRegions
        regions={props.board.touchRegions}
        testId={props.board.testId}
      />
      <ArenaOverlay overlay={props.board.overlay} testId={props.board.testId} />
    </>
  );
}
type RiderCamera = ReturnType<typeof riderCamera>;
function zoomOf(follow: RiderCamera, camera: ArenaCamera): number {
  return follow.rider() ? FOLLOW_ZOOM : camera.zoom;
}

function arenaBox(board: TrailArenaProps, camera: ArenaCamera) {
  const margin = wallRoom(board);
  const width = board.width + 2 * margin;
  const height = board.height + 2 * margin;
  return `${camera.x * width - margin} ${camera.y * height - margin} ${width / camera.zoom} ${height / camera.zoom}`;
}

function riderCamera(props: TrailArenaProps) {
  const [choice, setChoice] = createSignal<{
    scope: string;
    target: TrailRiderIndex | 'arena';
  }>();
  const local = createMemo(() =>
    props.riders
      .filter((r) => r.controlSlot !== null)
      .map((r) => r.index)
      .join(',')
  );
  const rider = createMemo(() => {
    if (props.round === undefined) return;
    const selected = choice();
    if (selected && selected.scope === local())
      return props.riders.find((r) => r.index === selected.target);
    if (props.camera === 'arena') return undefined;
    return props.riders.find((r) => String(r.index) === local());
  });
  return {
    rider,
    select: (target: TrailRiderIndex | 'arena') =>
      setChoice({ scope: local(), target }),
    session: () => (rider() ? `${rider()?.index}/${props.round}` : undefined),
  };
}

function followOrigin(board: TrailArenaProps, follow: RiderCamera) {
  type Tracking = ArenaCamera & {
    session: string;
    jump: boolean;
    transform: string;
  };
  return createMemo<Tracking | undefined>((previous) => {
    const session = follow.session();
    const rider = follow.rider();
    if (!session || !rider) return;
    const margin = wallRoom(board);
    const width = board.width + 2 * margin,
      height = board.height + 2 * margin;
    const prior = previous?.session === session ? previous : undefined;
    const axis = (cell: number, size: number, last?: number) =>
      followAxis(
        cell + 0.5 + margin,
        size,
        last === undefined ? undefined : last * size
      );
    const x = axis(rider.x, width, prior?.x),
      y = axis(rider.y, height, prior?.y);
    const jump =
      !prior ||
      Math.abs(x - prior.x * width) > 2 ||
      Math.abs(y - prior.y * height) > 2;
    const offset = (v: number) => (FOLLOW_ZOOM - 1) * margin - v * FOLLOW_ZOOM;
    return {
      session,
      x: x / width,
      y: y / height,
      zoom: FOLLOW_ZOOM,
      jump,
      transform: `matrix(${FOLLOW_ZOOM},0,0,${FOLLOW_ZOOM},${offset(x)},${offset(y)})`,
    };
  });
}

type FocusProps = {
  followed: TrailRiderIndex | undefined;
  toggle: (index: TrailRiderIndex) => void;
};
type FieldProps = FocusProps & { board: TrailArenaProps; arenaId: string };
function ArenaField(props: FieldProps) {
  const ground = () => groundRoom(props.board);
  const cells = createMemo(() => props.board.cells);
  const shapes = createMemo(() =>
    trailShapes(cells(), props.board.width, props.board.height)
  );
  return (
    <>
      <ArenaPatterns arenaId={props.arenaId} indices={TRAIL_RIDER_INDICES} />
      <rect
        class={styles['ground']}
        fill={`url(#${props.arenaId}-deck)`}
        x={-ground()}
        y={-ground()}
        width={props.board.width + 2 * ground()}
        height={props.board.height + 2 * ground()}
        rx="0.5"
      />
      <rect
        class={styles['floor']}
        width={props.board.width}
        height={props.board.height}
        rx="0.5"
        fill={`url(#${props.arenaId}-grid)`}
      />
      <CourseMarkers arenaId={props.arenaId} board={props.board} />
      <TouchDivider board={props.board} ground={ground()} />
      <For each={TRAIL_RIDER_INDICES}>
        {(index) => (
          <TrailPath
            arenaId={props.arenaId}
            index={index}
            shape={() => shapes()[index]}
            testId={props.board.testId}
          />
        )}
      </For>
      <rect
        class={styles['wall']}
        stroke={`url(#${props.arenaId}-rim)`}
        x={-ground()}
        y={-ground()}
        width={props.board.width + 2 * ground()}
        height={props.board.height + 2 * ground()}
        rx="0.5"
      />
      <Markers
        followed={props.followed}
        toggle={props.toggle}
        focusable={props.board.round !== undefined}
        riders={props.board.riders}
        crashes={props.board.crashes}
        counts={(index) => shapes()[index]?.count ?? 0}
        scale={props.board.heads === 'large' ? LARGE_HEAD_SCALE : 1}
        testId={props.board.testId}
      />
    </>
  );
}

function Markers(
  props: FocusProps & {
    focusable: boolean;
    riders: TrailArenaProps['riders'];
    crashes: TrailArenaProps['crashes'];
    counts: (index: TrailRiderIndex) => number;
    scale: number;
    testId: string;
  }
): JSX.Element {
  return (
    <>
      <For keyed={false} each={props.riders}>
        {(rider) => (
          <RiderHead
            focused={props.followed === rider().index}
            toggle={props.focusable ? props.toggle : undefined}
            rider={rider()}
            trailCount={props.counts(rider().index)}
            scale={props.scale}
            testId={props.testId}
          />
        )}
      </For>
      <For keyed={false} each={props.crashes}>
        {(crash) => (
          <CrashMarker
            crash={crash()}
            scale={props.scale}
            testId={props.testId}
          />
        )}
      </For>
    </>
  );
}

function TouchRegions(props: {
  regions: TrailArenaProps['touchRegions'];
  testId: string;
}): JSX.Element {
  return (
    <Show when={props.regions}>
      {(regions) => (
        <div
          class={styles['touchRegions']}
          data-testid={`${props.testId}-touch-regions`}
        >
          <For each={regions()}>
            {(label, index) => (
              <span data-testid={`${props.testId}-touch-${index()}`}>
                {label}
              </span>
            )}
          </For>
        </div>
      )}
    </Show>
  );
}

function TouchDivider(props: { board: TrailArenaProps; ground: number }) {
  return (
    <Show when={props.board.touchRegions}>
      <path
        class={styles['touchDivider']}
        d={`M ${props.board.width / 2} ${-props.ground} V ${props.board.height + props.ground}`}
      />
    </Show>
  );
}

function SpokenTurns(props: { board: TrailArenaProps }) {
  return (
    <VisuallyHidden>
      <For keyed={false} each={props.board.riders}>
        {(read) => (
          <Show
            when={
              props.board.enabled && read().alive && read().controlSlot !== null
            }
          >
            <For each={['up', 'right', 'down', 'left'] as const}>
              {(heading) => (
                <button
                  onPointerDown={(event) => event.stopPropagation()}
                  type="button"
                  tabindex={-1}
                  data-testid={`${props.board.testId}-steer-${read().index}-${heading}`}
                  onClick={() => {
                    const slot = read().controlSlot;
                    if (slot !== null && props.board.enabled && read().alive)
                      props.board.onDirection(heading, slot);
                  }}
                >{t`Steer ${read().label} ${heading}`}</button>
              )}
            </For>
          </Show>
        )}
      </For>
    </VisuallyHidden>
  );
}
