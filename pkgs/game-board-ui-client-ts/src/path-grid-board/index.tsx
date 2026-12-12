import { createBoardArrival } from '@pkgs/game-ui-client-ts/game-board-stage/board-presentation';
import {
  PATH_ART,
  pathColor,
} from '@pkgs/game-ui-client-ts/game-tile/board-art';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  Show,
  untrack,
} from 'solid-js';
import { cellGridStep } from '../cell-grid-board/index';
import type {
  PathGridBoardProps,
  PathGridEndpoint,
  PathGridLine,
} from '../path-grid-pointer';
import { createPathGridPointer, TraceSurface } from '../path-grid-pointer';
import { cellBox, center, extent, hexKey, runs } from './geometry';
import styles from './path-grid-board.module.css';
import { PortalMark, TerrainMarks } from './terrain';
import {
  boardNavigation,
  createBoardKeyEntry,
  createBoardViewport,
} from './viewport';

export type {
  PathGridBoardProps,
  PathGridEndpoint,
  PathGridLine,
  PathGridRejection,
  PathGridTone,
  PathGridTraceCancellation,
} from '../path-grid-pointer';

export function endpointLines(label: string): readonly string[] {
  if (label.length <= 4) return [label];
  const middle = label.length / 2;
  const spaces = [...label.matchAll(/ /g)].map((match) => match.index);
  const space = spaces.sort(
    (a, b) => Math.abs(a - middle) - Math.abs(b - middle)
  )[0];
  if (space !== undefined)
    return [label.slice(0, space), label.slice(space + 1)];
  const split = Math.ceil(middle);
  return [`${label.slice(0, split)}-`, label.slice(split)];
}

function EndpointGlyph(props: { endpoint: PathGridEndpoint }): JSX.Element {
  const lines = createMemo(() => endpointLines(props.endpoint.label));
  return (
    <span
      class={styles['endpoint']}
      aria-hidden="true"
      data-tracing={String(props.endpoint.tracing === true)}
      data-shape={props.endpoint.label.length > 2 ? 'tag' : 'ring'}
      style={{
        '--endpoint-lines': lines().length,
        '--endpoint-columns': Math.max(...lines().map((line) => line.length)),
        '--endpoint-glyph': /^\d+$/.test(props.endpoint.label) ? 0.6 : 0.8,
      }}
    >
      <For each={lines()}>
        {(line) => <span class={styles['endpoint-line']}>{line}</span>}
      </For>
    </span>
  );
}

function PathCell(props: {
  board: PathGridBoardProps;
  index: number;
  endpoint: PathGridEndpoint | undefined;
  focusable: boolean;
  onFocus: () => void;
  onKey: (event: KeyboardEvent) => void;
}): JSX.Element {
  const joined = createBoardArrival(() => props.endpoint?.connected === true);
  const label = createMemo(() => props.board.cellLabel(props.index));
  return (
    <SdkButton
      type="button"
      class={styles['cell']}
      data-cell={props.index}
      data-hole={props.board.terrain?.holes.has(props.index) ? '' : undefined}
      data-testid={`${props.board.testId}-cell-${props.index}`}
      data-tone={props.endpoint?.tone}
      style={{
        ...cellBox(props.board, props.index),
        '--path-color': props.endpoint
          ? pathColor(props.endpoint.tone)
          : undefined,
      }}
      data-joined={joined() || undefined}
      data-connected={String(props.endpoint?.connected === true)}
      data-selected={String(props.index === props.board.selectedCell)}
      data-rejected={
        props.board.rejected?.cell === props.index
          ? String(props.board.rejected.count % 2)
          : undefined
      }
      aria-current={
        props.index === props.board.selectedCell ? 'true' : undefined
      }
      aria-label={label()}
      aria-disabled={props.board.disabled === true ? 'true' : 'false'}
      tabindex={props.focusable ? 0 : -1}
      onFocus={() => props.onFocus()}
      onKeyDown={(event) => props.onKey(event)}
      onClick={(event) => {
        if (
          props.board.disabled !== true &&
          (props.board.onTraceStart === undefined || event.detail === 0)
        )
          props.board.onActivate?.(props.index);
      }}
    >
      <PortalMark board={props.board} cell={props.index} />
      <Show when={props.endpoint}>
        {(endpoint) => <EndpointGlyph endpoint={endpoint()} />}
      </Show>
    </SdkButton>
  );
}

function CableSegment(props: {
  line: PathGridLine;
  points: string;
}): JSX.Element {
  return (
    <Show
      when={!props.line.ghost}
      fallback={
        <polyline
          class={styles['ghost']}
          stroke={pathColor(props.line.tone)}
          data-ghost={props.line.id}
          points={props.points}
        />
      }
    >
      <polyline
        class={styles['line']}
        stroke-width={PATH_ART.width}
        data-path={props.line.id}
        data-tone={props.line.tone}
        data-connected={String(props.line.connected)}
        data-provisional={String(props.line.provisional === true)}
        points={props.points}
      />
      <Show
        when={props.line.stitch !== undefined && props.points.includes(' ')}
      >
        <path
          class={styles['thread']}
          stroke-dasharray={PATH_ART.stitches[props.line.stitch ?? 0]}
          d={`M${props.points}`}
        />
      </Show>
    </Show>
  );
}

function NumberlinkCable(props: {
  line: PathGridLine;
  board: PathGridBoardProps;
}): JSX.Element {
  const points = createMemo(() => runs(props.board, props.line.cells));
  const tip = createMemo(() =>
    props.line.connected || props.line.ghost
      ? undefined
      : props.line.cells.at(-1)
  );
  return (
    <g
      data-tone={props.line.tone}
      data-stitch={props.line.stitch}
      style={{ '--path-color': pathColor(props.line.tone) }}
      data-provisional={String(props.line.provisional === true)}
    >
      <For each={points()} keyed={false}>
        {(point) => <CableSegment line={props.line} points={point()} />}
      </For>
      <Show when={tip() !== undefined}>
        <circle
          class={styles['tip']}
          data-loose-end={props.line.id}
          data-active={String(props.line.provisional === true)}
          cx={center(props.board, tip() ?? 0).x}
          cy={center(props.board, tip() ?? 0).y}
          r={props.line.provisional === true ? 26 : 18}
        />
      </Show>
    </g>
  );
}

function PathLines(props: { board: PathGridBoardProps }): JSX.Element {
  return (
    <svg
      class={styles['lines']}
      viewBox={`0 0 ${extent(props.board).width * 100} ${extent(props.board).height * 100}`}
      aria-hidden="true"
    >
      <For
        keyed={(line) =>
          line.ghost === true ? `ghost:${line.id}` : `path:${line.id}`
        }
        each={props.board.lines}
      >
        {(line) => <NumberlinkCable line={line()} board={props.board} />}
      </For>
      <TerrainMarks board={props.board} />
    </svg>
  );
}

type BoardNavigation = ReturnType<typeof boardNavigation>;

type BoardListeners = {
  readonly release: (event: PointerEvent) => void;
  readonly lose: (event: PointerEvent) => void;
  readonly blur: () => void;
};

function attachBoard(
  element: HTMLDivElement,
  navigation: BoardNavigation,
  listeners: BoardListeners
): void {
  element.addEventListener('wheel', navigation.wheel, { passive: false });
  element.ownerDocument.addEventListener(
    'pointerdown',
    navigation.outside,
    true
  );
  element.ownerDocument.addEventListener('pointerup', listeners.release);
  element.ownerDocument.addEventListener('pointercancel', listeners.lose);
  element.ownerDocument.defaultView?.addEventListener('blur', listeners.blur);
}

function detachBoard(
  root: HTMLDivElement | undefined,
  navigation: BoardNavigation,
  listeners: BoardListeners
): void {
  root?.removeEventListener('wheel', navigation.wheel);
  root?.ownerDocument.removeEventListener(
    'pointerdown',
    navigation.outside,
    true
  );
  root?.ownerDocument.removeEventListener('pointerup', listeners.release);
  root?.ownerDocument.removeEventListener('pointercancel', listeners.lose);
  root?.ownerDocument.defaultView?.removeEventListener('blur', listeners.blur);
}

function boardControls(
  props: PathGridBoardProps,
  resizeFocus: (size: number) => void
) {
  let root: HTMLDivElement | undefined;
  const host = () => root;
  const viewport = createBoardViewport(props, host);
  const pointer = createPathGridPointer(props, host, viewport.bounds);
  const navigation = boardNavigation(viewport, pointer, host);
  const interrupt = () => {
    pointer.cancel();
    viewport.cancelContacts();
  };
  createEffect(
    () => [props.columns, props.rows] as const,
    ([columns, rows]) => {
      untrack(interrupt);
      viewport.reset();
      resizeFocus(columns * rows);
    }
  );
  createEffect(
    () => props.disabled,
    () => untrack(interrupt)
  );
  const listeners: BoardListeners = {
    release: (event) => {
      if (pointer.owns(event.pointerId) || viewport.points.has(event.pointerId))
        navigation.up(event);
    },
    lose: (event) => {
      if (pointer.owns(event.pointerId) || viewport.points.has(event.pointerId))
        navigation.lost(event);
    },
    blur: interrupt,
  };
  onCleanup(() => {
    detachBoard(root, navigation, listeners);
    pointer.cancel();
  });
  return {
    host,
    viewport,
    navigation,
    zoomKey(event: KeyboardEvent, index: number) {
      if (!viewport.key(event, index)) return false;
      pointer.cancel('interrupted', true);
      if (viewport.points.size) viewport.inspect();
      return true;
    },
    fit() {
      pointer.cancel();
      viewport.reset();
    },
    attach(element: HTMLDivElement) {
      root = element;
      attachBoard(element, navigation, listeners);
    },
  };
}

function onViewControl(event: Event) {
  return (
    event.target instanceof Element &&
    event.target.closest('[data-view-control]') !== null
  );
}

function FitControl(props: { testId: string; onFit: () => void }): JSX.Element {
  const { t } = useLingui();
  return (
    <div data-view-control="" class={styles['fit']}>
      <Button
        size="sm"
        intent="neutral"
        title={t`Fit board`}
        onClick={() => props.onFit()}
        dataSet={{ testid: `${props.testId}-fit` }}
      />
    </div>
  );
}

function createViewFocus(
  controls: ReturnType<typeof boardControls>,
  focus: () => number
) {
  const focusCell = (index: number): void =>
    controls
      .host()
      ?.querySelector<HTMLButtonElement>(`[data-cell="${index}"]`)
      ?.focus({ preventScroll: true });
  createEffect(
    () => controls.viewport.zoomed(),
    (zoomed) => {
      const board = controls.host();
      if (
        zoomed &&
        board?.contains(board.ownerDocument.activeElement) === false
      )
        focusCell(focus());
    }
  );
  const keepAtFit = (): void => {
    if (controls.viewport.view().scale === 1) focusCell(focus());
  };
  return {
    focusCell,
    fit(): void {
      controls.fit();
      keepAtFit();
    },
    key(event: KeyboardEvent): void {
      if (controls.zoomKey(event, focus())) keepAtFit();
    },
  };
}

function gridKey(
  props: PathGridBoardProps,
  event: KeyboardEvent,
  index: number
): number | null {
  if (props.terrain?.hex && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const diagonal = hexKey(props, index, event.key.toLowerCase());
    if (diagonal !== null) return diagonal;
  }
  return cellGridStep(event, index, props);
}

function createCellKeys(
  props: PathGridBoardProps,
  controls: ReturnType<typeof boardControls>,
  view: ReturnType<typeof createViewFocus>,
  marks: {
    readonly keyboard: () => void;
    readonly focus: (cell: number) => void;
  }
) {
  return (event: KeyboardEvent, index: number): void => {
    marks.keyboard();
    if (controls.zoomKey(event, index)) return;
    if (
      props.disabled !== true &&
      props.onCellKey?.(event.key, index) === true
    ) {
      event.preventDefault();
      return;
    }
    const next = gridKey(props, event, index);
    if (next === null) return;
    event.preventDefault();
    if (props.disabled !== true) props.onNavigate?.(next);
    const target = props.traceFocus?.(next) ?? next;
    controls.viewport.reveal(target);
    marks.focus(target);
    view.focusCell(target);
  };
}

function PathPlane(props: {
  board: PathGridBoardProps;
  cells: () => readonly number[];
  endpoints: () => ReadonlyMap<number, PathGridEndpoint>;
  focus: () => number;
  setFocus: (cell: number) => void;
  onKey: (event: KeyboardEvent, index: number) => void;
  transform: () => string;
}): JSX.Element {
  return (
    <div
      data-plane=""
      class={styles['plane']}
      style={{ transform: props.transform() }}
    >
      <PathLines board={props.board} />
      <For each={props.cells()}>
        {(index) => (
          <PathCell
            board={props.board}
            index={index}
            endpoint={props.endpoints().get(index)}
            focusable={props.focus() === index}
            onFocus={() => props.setFocus(index)}
            onKey={(event) => props.onKey(event, index)}
          />
        )}
      </For>
    </div>
  );
}

function pointerDownOnBoard(
  event: PointerEvent,
  navigation: BoardNavigation,
  setInput: (input: 'keyboard' | 'pointer') => void
): void {
  if (onViewControl(event)) return;
  setInput('pointer');
  navigation.down(event);
}

function keyDownOnBoard(
  event: KeyboardEvent,
  view: ReturnType<typeof createViewFocus>
): void {
  if (onViewControl(event)) view.key(event);
}

function createBoardIndexes(props: PathGridBoardProps) {
  const cells = createMemo(() =>
    Array.from({ length: props.columns * props.rows }, (_, index) => index)
  );
  const endpoints = createMemo(
    () => new Map(props.endpoints.map((endpoint) => [endpoint.cell, endpoint]))
  );
  return { cells, endpoints };
}

function pathGridStyle(size: ReturnType<typeof extent>) {
  return {
    '--path-canvas': PATH_ART.canvas,
    '--path-grid': PATH_ART.grid,
    '--path-diameter': `${PATH_ART.diameter}%`,
    '--path-columns': size.width,
    '--path-rows': size.height,
  };
}

/**
 * A fitted rectangular path surface. Rules and every interaction decision
 * belong to its consumer. Its game surface adapts across light and dark themes.
 */
export function PathGridBoard(props: PathGridBoardProps): JSX.Element {
  const [focus, setFocus] = createSignal(0);
  const [input, setInput] = createSignal<'keyboard' | 'pointer'>('keyboard');
  const { cells, endpoints } = createBoardIndexes(props);
  const tracing = () =>
    props.disabled !== true && props.onTraceStart !== undefined;
  const controls = boardControls(props, (size) =>
    setFocus((cell) => (cell >= size ? 0 : cell))
  );
  const { viewport, navigation } = controls;
  const view = createViewFocus(controls, focus);
  createBoardKeyEntry(props, controls.host, () => {
    setInput('keyboard');
    view.focusCell(focus());
  });
  const key = createCellKeys(props, controls, view, {
    keyboard: () => setInput('keyboard'),
    focus: setFocus,
  });
  return (
    <TraceSurface
      board={props}
      ref={controls.attach}
      class={styles['board']}
      data-game-surface="numberlink"
      role="group"
      aria-label={props.label}
      aria-describedby={props.describedBy}
      title={viewport.enabled() ? props.navigationHint : undefined}
      data-testid={props.testId}
      data-tracing={String(tracing())}
      data-input={input()}
      data-pannable={viewport.zoomed() ? '' : undefined}
      {...dataAttrs({ component: 'PathGridBoard' })}
      data-hex={props.terrain?.hex ? '' : undefined}
      style={pathGridStyle(extent(props))}
      onPointerDown={(event) => pointerDownOnBoard(event, navigation, setInput)}
      onKeyDown={(event) => keyDownOnBoard(event, view)}
      onPointerMove={navigation.move}
      onPointerUp={navigation.up}
      onPointerCancel={navigation.lost}
      onLostPointerCapture={navigation.lost}
    >
      <PathPlane
        board={props}
        cells={cells}
        endpoints={endpoints}
        focus={focus}
        setFocus={setFocus}
        onKey={key}
        transform={viewport.transform}
      />
      <Show when={viewport.zoomed()}>
        <FitControl testId={props.testId} onFit={view.fit} />
      </Show>
    </TraceSurface>
  );
}
