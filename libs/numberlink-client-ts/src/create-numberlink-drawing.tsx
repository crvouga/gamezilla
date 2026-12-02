import {
  extendNumberlinkDrawing,
  severedTails,
  startNumberlinkDrawing,
} from '@libs/numberlink-shared-ts/numberlink-drawing';
import { applyNumberlinkAction } from '@libs/numberlink-shared-ts/numberlink-state';
import type {
  Cell,
  NumberlinkAction,
  NumberlinkDefinition,
  NumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { sameCell } from '@libs/numberlink-shared-ts/numberlink-types';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from 'solid-js';

type DrawingPorts = {
  readonly definition: Accessor<NumberlinkDefinition>;
  readonly state: Accessor<NumberlinkState>;
  readonly disabled: Accessor<boolean>;
  readonly onAction: (action: NumberlinkAction) => void;
};

function cellAt(index: number, width: number): Cell {
  return { x: index % width, y: Math.floor(index / width) };
}

function pairAt(
  definition: NumberlinkDefinition,
  state: NumberlinkState,
  cell: Cell
): string | undefined {
  return (
    definition.pairs.find((pair) =>
      pair.endpoints.some((endpoint) => sameCell(endpoint, cell))
    )?.id ??
    state.paths.find((path) => path.cells.some((at) => sameCell(at, cell)))
      ?.pairId
  );
}

function createRejection() {
  const [rejected, setRejected] = createSignal<{
    readonly cell: number;
    readonly count: number;
  } | null>(null);
  return {
    rejected,
    reject: (cell: number): void => {
      setRejected((previous) => ({ cell, count: (previous?.count ?? 0) + 1 }));
    },
  };
}

function createGesture(ports: DrawingPorts) {
  let current: NumberlinkAction | null = null;
  const [shown, setShown] = createSignal<NumberlinkAction | null>(null);
  const set = (action: NumberlinkAction | null): void => {
    current = action;
    setShown(action);
  };
  const preview = createMemo(() => {
    const action = shown();
    if (action === null) return ports.state();
    const next = applyNumberlinkAction(
      ports.definition(),
      ports.state(),
      action
    );
    return next.valid ? next.value : ports.state();
  });
  const severed = createMemo(() =>
    shown() === null ? [] : severedTails(ports.state(), preview())
  );
  createEffect(
    () => [ports.definition(), ports.state(), ports.disabled()] as const,
    () => {
      set(null);
    }
  );
  return { current: () => current, shown, set, preview, severed };
}

type Gesture = ReturnType<typeof createGesture>;
type Rejection = ReturnType<typeof createRejection>;

function createPointerDrawing(
  ports: DrawingPorts,
  drawing: Gesture,
  rejection: Rejection
) {
  const cell = (index: number): Cell => cellAt(index, ports.definition().width);
  const cancel = (): void => {
    drawing.set(null);
  };
  const begin = (index: number): void => {
    if (ports.disabled()) return;
    const action = startNumberlinkDrawing(
      ports.definition(),
      ports.state(),
      cell(index)
    );
    if (action === null) rejection.reject(index);
    drawing.set(action);
  };
  const extend = (index: number): void => {
    const current = drawing.current();
    if (current === null || ports.disabled()) return;
    const move = extendNumberlinkDrawing(
      ports.definition(),
      current,
      cell(index)
    );
    if (move.outcome === 'blocked') rejection.reject(index);
    if (move.outcome !== 'unchanged' && move.outcome !== 'blocked')
      drawing.set(move.drawing);
  };
  const finish = (): void => {
    const action = drawing.current();
    cancel();
    if (action === null || action.cells.length < 2 || ports.disabled()) return;
    const next = applyNumberlinkAction(
      ports.definition(),
      ports.state(),
      action
    );
    if (
      next.valid &&
      JSON.stringify(next.value) !== JSON.stringify(ports.state())
    )
      ports.onAction(action);
  };
  const activate = (index: number): void => {
    if (drawing.current() === null) begin(index);
    else {
      extend(index);
      finish();
    }
  };
  return { begin, extend, finish, cancel, activate };
}

function createKeyDrawing(ports: DrawingPorts, drawing: Gesture) {
  return (name: string, index: number): boolean => {
    if (name === 'Escape') {
      drawing.set(null);
      return true;
    }
    if (name !== 'Backspace' && name !== 'Delete') return false;
    const id = pairAt(
      ports.definition(),
      ports.state(),
      cellAt(index, ports.definition().width)
    );
    drawing.set(null);
    if (id !== undefined && !ports.disabled())
      ports.onAction({ pairId: id, cells: [] });
    return true;
  };
}

export function createNumberlinkDrawing(ports: DrawingPorts) {
  const drawing = createGesture(ports);
  const rejection = createRejection();
  const pointer = createPointerDrawing(ports, drawing, rejection);
  return {
    gesture: drawing.shown,
    preview: drawing.preview,
    severed: drawing.severed,
    rejected: () => rejection.rejected() ?? undefined,
    begin: pointer.begin,
    extend: pointer.extend,
    finish: pointer.finish,
    cancel: pointer.cancel,
    activate: pointer.activate,
    key: createKeyDrawing(ports, drawing),
  };
}
