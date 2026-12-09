import {
  drawingReachedMatch,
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
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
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
  readonly finishAtEnd: Accessor<boolean>;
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

function createDrawingCommands(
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
  const extend = (index: number): void => {
    const current = drawing.current();
    if (current === null || ports.disabled()) return;
    const move = extendNumberlinkDrawing(
      ports.definition(),
      current,
      cell(index)
    );
    if (move.outcome === 'blocked') rejection.reject(index);
    if (move.drawing === current) return;
    drawing.set(move.drawing);
    if (
      ports.finishAtEnd() &&
      drawingReachedMatch(ports.definition(), move.drawing)
    )
      finish();
  };
  return { cell, cancel, begin, extend, finish };
}

type DrawingCommands = ReturnType<typeof createDrawingCommands>;

function createDrawingInput(
  ports: DrawingPorts,
  drawing: Gesture,
  commands: DrawingCommands,
  cue: ReturnType<typeof useUiCue>
) {
  const activate = (index: number): void => {
    if (drawing.current() === null) commands.begin(index);
    else {
      commands.extend(index);
      commands.finish();
    }
  };
  const key = (name: string, index: number): boolean => {
    if (name === 'Escape') {
      if (drawing.current() !== null) cue('cancel');
      commands.cancel();
      return true;
    }
    if (name !== 'Backspace' && name !== 'Delete') return false;
    const id = pairAt(ports.definition(), ports.state(), commands.cell(index));
    commands.cancel();
    if (id !== undefined && !ports.disabled())
      ports.onAction({ pairId: id, cells: [] });
    return true;
  };
  return { activate, key };
}

export function createNumberlinkDrawing(ports: DrawingPorts) {
  const cue = useUiCue();
  const drawing = createGesture(ports);
  const rejection = createRejection();
  const commands = createDrawingCommands(ports, drawing, rejection);
  const input = createDrawingInput(ports, drawing, commands, cue);
  return {
    gesture: drawing.shown,
    preview: drawing.preview,
    severed: drawing.severed,
    rejected: () => rejection.rejected() ?? undefined,
    begin: commands.begin,
    extend: commands.extend,
    finish: commands.finish,
    cancel: commands.cancel,
    activate: input.activate,
    key: input.key,
  };
}
