import {
  type DrawingMove,
  drawingReachedMatch,
  extendNumberlinkDrawing,
  pathAt,
  reachedEndPlace,
  severedTails,
  startNumberlinkDrawing,
} from '@libs/numberlink-shared-ts/numberlink-drawing';
import {
  applyNumberlinkAction,
  previewNumberlinkAction,
} from '@libs/numberlink-shared-ts/numberlink-state';
import { hasCell } from '@libs/numberlink-shared-ts/numberlink-terrain';
import type {
  Cell,
  NumberlinkAction,
  NumberlinkDefinition,
  NumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { sameCell } from '@libs/numberlink-shared-ts/numberlink-types';
import type { PathGridTraceCancellation } from '@pkgs/game-board-ui-client-ts/path-grid-board';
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
    )?.id ?? pathAt(definition, state, cell)?.pairId
  );
}

function createRejection(cue: ReturnType<typeof useUiCue>) {
  const [rejected, setRejected] = createSignal<{
    readonly cell: number;
    readonly count: number;
  } | null>(null);
  return {
    rejected,
    reject: (cell: number): void => {
      cue('drop-rejected');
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
    return action === null
      ? ports.state()
      : previewNumberlinkAction(ports.state(), action, ports.definition());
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

function commitIfChanged(ports: DrawingPorts, action: NumberlinkAction): void {
  if (ports.disabled()) return;
  const next = applyNumberlinkAction(ports.definition(), ports.state(), action);
  if (
    next.valid &&
    JSON.stringify(next.value) !== JSON.stringify(ports.state())
  )
    ports.onAction(action);
}

function createDrawingStroke(
  ports: DrawingPorts,
  drawing: Gesture,
  rejection: Rejection
) {
  let overshot = false;
  let releaseBlocked = false;
  const reset = (action: NumberlinkAction | null): void => {
    overshot = false;
    releaseBlocked = false;
    drawing.set(action);
  };
  const applyMove = (
    definition: NumberlinkDefinition,
    current: NumberlinkAction,
    move: DrawingMove,
    at: Cell,
    index: number
  ): void => {
    if (move.outcome === 'blocked') {
      releaseBlocked = true;
      rejection.reject(index);
    } else if (releaseBlocked && hasCell(move.drawing.cells, at)) {
      releaseBlocked = false;
    }
    if (move.drawing === current) return;
    drawing.set(move.drawing);
    const destination = reachedEndPlace(definition, move.drawing, at);
    if (destination === 'beyond') {
      overshot = true;
      releaseBlocked = true;
    }
  };
  const extend = (index: number): void => {
    const current = drawing.current();
    if (current === null || ports.disabled()) return;
    const definition = ports.definition();
    const at = cellAt(index, definition.width);
    const place = reachedEndPlace(definition, current, at);
    if (place === 'beyond' || (overshot && place === 'stroke')) {
      overshot = true;
      releaseBlocked = place === 'beyond';
      return;
    }
    overshot = false;
    const move = extendNumberlinkDrawing(definition, current, at);
    if (
      move.drawing !== current &&
      ports.finishAtEnd() &&
      drawingReachedMatch(definition, move.drawing)
    ) {
      reset(null);
      commitIfChanged(ports, move.drawing);
      return;
    }
    applyMove(definition, current, move, at, index);
  };
  return { reset, extend, releaseBlocked: () => releaseBlocked };
}

function createDrawingCommands(
  ports: DrawingPorts,
  drawing: Gesture,
  rejection: Rejection
) {
  const cell = (index: number): Cell => cellAt(index, ports.definition().width);
  const stroke = createDrawingStroke(ports, drawing, rejection);
  const cancel = (): void => stroke.reset(null);
  const begin = (index: number): void => {
    if (ports.disabled()) return;
    stroke.reset(
      startNumberlinkDrawing(ports.definition(), ports.state(), cell(index))
    );
  };
  const finish = (): void => {
    const action = stroke.releaseBlocked() ? null : drawing.current();
    cancel();
    if (action !== null && action.cells.length >= 2)
      commitIfChanged(ports, action);
  };
  const tap = (): void => {
    const action = drawing.current();
    cancel();
    if (action === null) return;
    commitIfChanged(
      ports,
      action.cells.length < 2 ? { pairId: action.pairId, cells: [] } : action
    );
  };
  return { cell, cancel, begin, extend: stroke.extend, finish, tap };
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
  const rejection = createRejection(cue);
  const commands = createDrawingCommands(ports, drawing, rejection);
  const input = createDrawingInput(ports, drawing, commands, cue);
  return {
    gesture: drawing.shown,
    traceFocus: (index: number) => {
      const head = drawing.current()?.cells.at(-1);
      return head ? head.y * ports.definition().width + head.x : index;
    },
    preview: drawing.preview,
    severed: drawing.severed,
    rejected: () => rejection.rejected() ?? undefined,
    begin: commands.begin,
    extend: commands.extend,
    finish: commands.finish,
    cancel: commands.cancel,
    release: (reason: PathGridTraceCancellation): void => {
      if (reason === 'stationary') commands.tap();
      else commands.cancel();
    },
    activate: input.activate,
    key: input.key,
  };
}
