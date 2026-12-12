import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, createUniqueId, For, Show } from 'solid-js';
import {
  ArenaInspection,
  ArenaSurface,
  controlledSlots,
  RiderCameraPicker,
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
  const input = trailArenaInput(props);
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
      aria-describedby={props.instructionsId}
      tabindex={interactive() ? 0 : -1}
      onKeyDown={input.keyDown}
      onPointerDown={input.pointerDown}
      onPointerMove={input.pointerMove}
      onPointerUp={input.pointerUp}
      onPointerCancel={input.pointerUp}
      onLostPointerCapture={input.pointerUp}
      onBlur={input.clear}
    >
      <ArenaBody
        board={props}
        arenaId={arenaId}
        camera={camera()}
        controller={controller}
        follow={follow}
        interactive={interactive()}
      />
    </ArenaSurface>
  );
}

function zoomOf(follow: RiderCamera, camera: ArenaCamera): number {
  return follow.rider() ? FOLLOW_ZOOM : camera.zoom;
}

type RiderCamera = ReturnType<typeof riderCamera>;

function mountedDrawing(drawing: SVGSVGElement | undefined): SVGSVGElement {
  if (drawing === undefined)
    throw new Error('The arena drawing is not mounted.');
  return drawing;
}

function ArenaBody(props: {
  board: TrailArenaProps;
  arenaId: string;
  camera: ArenaCamera;
  controller: ReturnType<typeof inspectionCamera>;
  follow: RiderCamera;
  interactive: boolean;
}) {
  let drawing: SVGSVGElement | undefined;
  return (
    <>
      <svg
        ref={(element) => {
          drawing = element;
        }}
        class={styles['drawing']}
        data-testid={`${props.board.testId}-drawing`}
        viewBox={arenaBox(
          props.board,
          props.follow.rider() ? FIT : props.camera
        )}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <TrackedField
          board={props.board}
          follow={props.follow}
          arenaId={props.arenaId}
        />
      </svg>
      <Show
        when={
          props.board.inspectable && !props.interactive && !props.follow.rider()
        }
      >
        <ArenaInspection
          drawing={() => mountedDrawing(drawing)}
          camera={props.camera}
          controller={props.controller}
        />
      </Show>
      <ArenaPicker
        board={props.board}
        camera={props.camera}
        controller={props.controller}
        follow={props.follow}
        drawing={() => drawing}
      />
      <TouchRegions
        regions={props.board.touchRegions}
        testId={props.board.testId}
      />
      <ArenaOverlay overlay={props.board.overlay} testId={props.board.testId} />
    </>
  );
}

function ArenaPicker(props: {
  board: TrailArenaProps;
  camera: ArenaCamera;
  controller: ReturnType<typeof inspectionCamera>;
  follow: RiderCamera;
  drawing: () => SVGSVGElement | undefined;
}) {
  const choose = (target: TrailRiderIndex | 'arena' | 'free') => {
    props.follow.select(target === 'free' ? 'arena' : target);
    props.controller.fit();
    if (target === 'free') props.controller.scale(2);
    if (controlledSlots(props.board) > 0)
      props.drawing()?.parentElement?.focus({ preventScroll: true });
  };
  return (
    <Show when={props.board.round !== undefined}>
      <RiderCameraPicker
        riders={props.board.riders}
        inspectable={props.board.inspectable === true}
        selected={String(
          props.follow.rider()?.index ??
            (props.camera.zoom > 1 ? 'free' : 'arena')
        )}
        choose={choose}
      />
    </Show>
  );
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

function TrackedField(props: {
  board: TrailArenaProps;
  follow: ReturnType<typeof riderCamera>;
  arenaId: string;
}) {
  return (
    <Show
      when={props.follow.session()}
      keyed
      fallback={<ArenaField board={props.board} arenaId={props.arenaId} />}
    >
      {(_session) => (
        <FollowingField
          board={props.board}
          rider={props.follow.rider}
          arenaId={props.arenaId}
        />
      )}
    </Show>
  );
}

function FollowingField(props: {
  board: TrailArenaProps;
  rider: () => TrailArenaProps['riders'][number] | undefined;
  arenaId: string;
}) {
  const margin = () => wallRoom(props.board);
  const origin = createMemo<{ x: number; y: number; jump: boolean }>(
    (previous) => {
      const rider = props.rider();
      const axis = (cell: number, size: number, prior?: number) =>
        followAxis(cell + 0.5 + margin(), size + 2 * margin(), prior);
      const x = axis(rider?.x ?? 0, props.board.width, previous?.x);
      const y = axis(rider?.y ?? 0, props.board.height, previous?.y);
      const jump =
        previous !== undefined &&
        props.board.gates !== undefined &&
        (Math.abs(x - previous.x) > 2 || Math.abs(y - previous.y) > 2);
      return { x, y, jump };
    }
  );
  const offset = (v: number) => (FOLLOW_ZOOM - 1) * margin() - v * FOLLOW_ZOOM;
  return (
    <g
      data-follow-field=""
      class={origin().jump ? undefined : styles['followingField']}
      style={{
        transform: `matrix(${FOLLOW_ZOOM},0,0,${FOLLOW_ZOOM},${offset(origin().x)},${offset(origin().y)})`,
      }}
    >
      <ArenaField board={props.board} arenaId={props.arenaId} />
    </g>
  );
}

function ArenaField(props: { board: TrailArenaProps; arenaId: string }) {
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
        riders={props.board.riders}
        crashes={props.board.crashes}
        counts={(index) => shapes()[index]?.count ?? 0}
        scale={props.board.heads === 'large' ? LARGE_HEAD_SCALE : 1}
        testId={props.board.testId}
      />
    </>
  );
}

function Markers(props: {
  riders: TrailArenaProps['riders'];
  crashes: TrailArenaProps['crashes'];
  counts: (index: TrailRiderIndex) => number;
  scale: number;
  testId: string;
}): JSX.Element {
  return (
    <>
      <For keyed={false} each={props.riders}>
        {(rider) => (
          <RiderHead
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
