import {
  CELLS,
  cellLabel,
  SHIPS,
  type ShipId,
  shipLength,
} from '@libs/battleship-shared-ts/battleship-board';
import type { Orientation } from '@libs/battleship-shared-ts/battleship-fleet';
import { t } from '@lingui/core/macro';
import type { CellGridCell } from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import type { GameSetupBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import { type Accessor, createMemo, createSignal } from 'solid-js';
import {
  GLYPHS,
  orientationName,
  refusalText,
  shipName,
} from './battleship-copy';
import {
  type Draft,
  draftShipAt,
  encodeDraft,
  type PlacementOutcome,
  type PlacementPreview,
  parseDraft,
  placeInDraft,
  previewPlacement,
  removeFromDraft,
  unplacedShips,
} from './battleship-draft';

import { type FleetDrag, pickUpShip } from './battleship-drag';
import { hullEdges } from './battleship-hull';

export type SetupController = {
  readonly pickup: (cell: string) => FleetDrag | undefined;
  readonly draft: Accessor<Draft>;
  readonly selected: Accessor<ShipId | null>;
  readonly orientation: Accessor<Orientation>;
  readonly refusal: Accessor<string | null>;
  readonly cells: Accessor<readonly CellGridCell[]>;
  readonly status: Accessor<string>;
  readonly instruction: Accessor<string>;
  readonly choose: (ship: ShipId) => void;
  readonly place: (cell: string) => void;
  readonly rotate: () => void;
  readonly rotateKey: (key: string) => boolean;
  readonly remove: () => void;
  readonly preview: (cell: string | null) => void;
};
type SetupView = {
  readonly draft: Draft;
  readonly selected: ShipId | null;
  readonly enabled: boolean;
};
type SetupState = {
  readonly props: GameSetupBoardProps;
  readonly draft: Accessor<Draft>;
  readonly selected: Accessor<ShipId | null>;
  readonly orientation: Accessor<Orientation>;
  /** The preview under the pointer or a drag, if any. */
  readonly activePreview: Accessor<PlacementPreview | null>;
  readonly setChosen: (ship: ShipId | null) => void;
  readonly setOrientation: (orientation: Orientation) => void;
  readonly setRefusal: (text: string | null) => void;
};
type SetupActions = Pick<
  SetupController,
  'choose' | 'place' | 'rotate' | 'remove'
>;

function previewCells(
  cells: readonly CellGridCell[],
  preview: PlacementPreview | null
): readonly CellGridCell[] {
  if (!preview) return cells;
  return cells.map((cell) =>
    preview.cells.includes(cell.id)
      ? {
          ...cell,
          tone: preview.valid ? cell.tone : 'alert',
          glyph: preview.valid ? cell.glyph || GLYPHS.fits : GLYPHS.refused,
          emphasis: preview.valid ? 'preview' : 'refused',
          previewEdges: hullEdges(preview.cells, cell.id),
        }
      : cell
  );
}
function setupCell(cell: string, view: SetupView): CellGridCell {
  const label = cellLabel(cell);
  const occupant = draftShipAt(view.draft, cell);
  const name = occupant === null ? '' : shipName(occupant.ship);
  return {
    id: cell,
    glyph: occupant ? GLYPHS.ship : '',
    tone: occupant === null ? 'open' : 'occupied',
    edges: occupant ? hullEdges(occupant.cells, cell) : undefined,
    outlined: occupant !== null && occupant.ship === view.selected,
    enabled: view.enabled,
    label: occupant === null ? t`${label}: open water` : t`${label}: ${name}`,
  };
}
function statusText(
  draft: Draft,
  selected: ShipId | null,
  _orientation: Orientation
): string {
  if (unplacedShips(draft).length === 0)
    return t`All five ships placed. Your fleet is ready.`;
  const placed = draft.size;
  const total = SHIPS.length;
  const count = t`${placed} of ${total} ships placed.`;
  if (selected === null) return count;
  return count;
}
function placementInstruction(
  selected: ShipId | null,
  orientation: Orientation
): string {
  if (selected === null)
    return t`Drag a ship to move it, or choose it to rotate or remove it.`;
  const name = shipName(selected);
  const length = shipLength(selected);
  const direction = orientationName(orientation);
  return t`${name}: ${length} cells ${direction}. Tap its first cell to place it or drag to preview placement.`;
}

function previewRefusal(
  draft: Draft,
  ship: ShipId | null,
  bow: string | null,
  orientation: Orientation
): string | null {
  if (ship === null || bow === null) return null;
  const outcome = placeInDraft(draft, ship, { bow, orientation });
  if (outcome.ok) return null;
  const reason = refusalText(ship, outcome.refusal);
  return outcome.refusal.kind === 'overlap'
    ? t`${reason} That spot is taken: choose another bow cell or rotate.`
    : t`${reason} Choose another bow cell or rotate.`;
}

function commit(
  state: SetupState,
  ship: ShipId,
  outcome: PlacementOutcome
): boolean {
  if (!outcome.ok) {
    state.setRefusal(refusalText(ship, outcome.refusal));
    return false;
  }
  state.setRefusal(null);
  state.props.onChange(encodeDraft(outcome.draft));
  return true;
}
function setupActions(state: SetupState): SetupActions {
  const editable = (): ShipId | null =>
    state.props.locked ? null : state.selected();
  return {
    choose: (ship) => {
      if (state.props.locked) return;
      state.setChosen(ship);
      state.setRefusal(null);
      const placed = state.draft().get(ship);
      if (placed !== undefined) state.setOrientation(placed.orientation);
    },
    place: (cell) => {
      const ship = editable();
      if (ship === null) return;
      const placement = { bow: cell, orientation: state.orientation() };
      if (commit(state, ship, placeInDraft(state.draft(), ship, placement)))
        state.setChosen(null);
    },
    rotate: () => {
      const ship = editable();
      if (ship === null) return;
      const next: Orientation = state.orientation() === 'h' ? 'v' : 'h';
      state.setOrientation(next);
      const placed = state.draft().get(ship);
      if (placed === undefined) {
        state.setRefusal(null);
        return;
      }
      const placement = { bow: placed.bow, orientation: next };
      commit(state, ship, placeInDraft(state.draft(), ship, placement));
    },
    remove: () => {
      const ship = editable();
      if (ship === null || !state.draft().has(ship)) return;
      state.setRefusal(null);
      state.setChosen(ship);
      state.props.onChange(encodeDraft(removeFromDraft(state.draft(), ship)));
    },
  };
}

function setupViews(
  state: SetupState
): Pick<SetupController, 'cells' | 'status'> {
  const chart = createMemo(() =>
    CELLS.map((cell) =>
      setupCell(cell, {
        draft: state.draft(),
        selected: state.selected(),
        enabled: !state.props.locked && state.selected() !== null,
      })
    )
  );
  const cells = createMemo(() => previewCells(chart(), state.activePreview()));
  const status = createMemo(() =>
    statusText(state.draft(), state.selected(), state.orientation())
  );
  return { cells, status };
}

function pickupAction(
  state: SetupState,
  hooks: {
    readonly setDrag: (preview: PlacementPreview | null) => void;
    readonly setHovered: (cell: string | null) => void;
  }
): SetupController['pickup'] {
  return (cell) =>
    state.props.locked
      ? undefined
      : pickUpShip(
          {
            draft: state.draft(),
            selected: state.selected(),
            orientation: state.orientation(),
            show: (preview) => {
              hooks.setDrag(preview);
              if (!preview) hooks.setHovered(null);
            },
            place: (ship, placement) => {
              if (
                !state.props.locked &&
                commit(
                  state,
                  ship,
                  placeInDraft(state.draft(), ship, placement)
                )
              )
                state.setChosen(null);
            },
          },
          cell
        );
}

function instructionText(
  state: SetupState,
  hovered: Accessor<string | null>,
  refused: boolean
): string {
  return (
    (refused
      ? previewRefusal(
          state.draft(),
          state.selected(),
          hovered(),
          state.orientation()
        )
      : null) ?? placementInstruction(state.selected(), state.orientation())
  );
}

export function createSetupController(
  props: GameSetupBoardProps
): SetupController {
  const draft = createMemo(() => parseDraft(props.setup));
  const [chosen, setChosen] = createSignal<ShipId | null>(null);
  const [orientation, setOrientation] = createSignal<Orientation>('h');
  const [hovered, setHovered] = createSignal<string | null>(null);
  const [refusal, setRefusal] = createSignal<string | null>(null);
  const selected = createMemo(
    () => chosen() ?? unplacedShips(draft())[0] ?? null
  );
  const placing = createMemo(() => {
    const ship = selected();
    const bow = hovered();
    if (props.locked || ship === null || bow === null) return null;
    return previewPlacement(draft(), ship, { bow, orientation: orientation() });
  });
  const [drag, setDrag] = createSignal<PlacementPreview | null>(null);
  const state: SetupState = {
    props,
    draft,
    selected,
    orientation,
    activePreview: () => drag() ?? placing(),
    setChosen,
    setOrientation,
    setRefusal,
  };
  const actions = setupActions(state);
  const views = setupViews(state);
  return {
    ...actions,
    rotateKey: (key) => {
      if (key.toLowerCase() !== 'r') return false;
      actions.rotate();
      return true;
    },
    pickup: pickupAction(state, { setDrag, setHovered }),
    draft,
    selected,
    orientation,
    refusal,
    cells: views.cells,
    status: views.status,
    instruction: () =>
      instructionText(state, hovered, !drag() && placing()?.valid === false),
    preview: setHovered,
  };
}
