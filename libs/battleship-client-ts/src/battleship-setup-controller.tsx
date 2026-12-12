import {
  CELLS,
  cellLabel,
  SHIPS,
  type ShipId,
  shipLength,
} from '@libs/battleship-shared-ts/battleship-board';
import type {
  Orientation,
  Placement,
} from '@libs/battleship-shared-ts/battleship-fleet';
import { t } from '@lingui/core/macro';
import type { BattleshipShipOverlayItem } from '@pkgs/game-board-ui-client-ts/battleship-ships';
import type { CellGridCell } from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import {
  type GameCuePort,
  useGameCuePort,
} from '@pkgs/turn-game-client-ts/game-cue-port';
import type { GameSetupBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import {
  type UiCuePort,
  useUiCue,
} from '@pkgs/ui-root-client-ts/theme-context';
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
import {
  draftShipOverlays,
  hullEdges,
  withPlacementPreview,
} from './battleship-fleet-art';

export type SetupGuidance = { readonly text: string; readonly hint: string };

export type SetupController = {
  readonly pickup: (cell: string) => FleetDrag | undefined;
  readonly draft: Accessor<Draft>;
  readonly selected: Accessor<ShipId | null>;
  readonly orientation: Accessor<Orientation>;
  readonly refusal: Accessor<string | null>;
  readonly cells: Accessor<readonly CellGridCell[]>;
  readonly ships: Accessor<readonly BattleshipShipOverlayItem[]>;
  readonly status: Accessor<string>;
  readonly instruction: Accessor<SetupGuidance>;
  readonly choose: (ship: ShipId) => void;
  readonly hold: (cell: string) => boolean;
  readonly activate: (cell: string) => void;
  readonly place: (cell: string) => void;
  readonly rotate: () => void;
  readonly rotateKey: (key: string, cell: string) => boolean;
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
  readonly setChosen: (ship: ShipId | null) => void;
  readonly setOrientation: (orientation: Orientation) => void;
  readonly setRefusal: (text: string | null) => void;
  readonly setDrag: (preview: PlacementPreview | null) => void;
  readonly setHovered: (cell: string | null) => void;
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
    enabled: view.enabled && (view.selected !== null || occupant !== null),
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
): SetupGuidance {
  if (selected === null)
    return {
      text: '',
      hint: t`Tap a ship to rotate. Drag to move, or hold it and tap water. Hold water to zoom.`,
    };
  const name = shipName(selected);
  const length = shipLength(selected);
  const direction = orientationName(orientation);
  return {
    text: t`${name}: ${length} cells ${direction}.`,
    hint: t`Tap water to place. Tap the selected ship to rotate.`,
  };
}

function previewRefusal(
  draft: Draft,
  ship: ShipId | null,
  bow: string | null,
  orientation: Orientation
): SetupGuidance | null {
  if (ship === null || bow === null) return null;
  const outcome = placeInDraft(draft, ship, { bow, orientation });
  if (outcome.ok) return null;
  return {
    text: refusalText(ship, outcome.refusal),
    hint:
      outcome.refusal.kind === 'overlap'
        ? t`That spot is taken: choose another bow cell or rotate.`
        : t`Choose another bow cell or rotate.`,
  };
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
function setupActions(state: SetupState, gameCues: GameCuePort): SetupActions {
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
      if (commit(state, ship, placeInDraft(state.draft(), ship, placement))) {
        gameCues.play('ship-place');
        state.setChosen(null);
      }
    },
    rotate: () => {
      const ship = editable();
      if (ship === null) return;
      const next: Orientation = state.orientation() === 'h' ? 'v' : 'h';

      const placed = state.draft().get(ship);
      if (
        placed &&
        !commit(
          state,
          ship,
          placeInDraft(state.draft(), ship, {
            bow: placed.bow,
            orientation: next,
          })
        )
      )
        return;
      state.setRefusal(null);
      state.setOrientation(next);
      gameCues.play('ship-rotate');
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

function placeDragged(
  state: SetupState,
  cue: UiCuePort
): (ship: ShipId, placement: Placement) => void {
  return (ship, placement) => {
    if (state.props.locked) return;
    const placed = commit(
      state,
      ship,
      placeInDraft(state.draft(), ship, placement)
    );
    cue(placed ? 'pick' : 'warning');
    if (placed) state.setChosen(null);
  };
}

function hullActions(
  state: SetupState,
  actions: SetupActions,
  cues: GameCuePort,
  cue: UiCuePort
) {
  function turn(cell: string) {
    const hull = draftShipAt(state.draft(), cell);
    if (!hull || state.props.locked) return false;
    state.setHovered(null);
    const orientation = hull.orientation === 'h' ? 'v' : 'h';
    const result = placeInDraft(state.draft(), hull.ship, {
      bow: hull.bow,
      orientation,
    });
    if (commit(state, hull.ship, result)) {
      if (state.selected() === hull.ship) state.setOrientation(orientation);
      cues.play('ship-rotate');
    } else cue('warning');
    return true;
  }
  function hold(cell: string) {
    const hull = draftShipAt(state.draft(), cell);
    if (!hull || state.props.locked) return false;
    state.setHovered(null);
    if (state.selected() === hull.ship) actions.remove();
    else actions.choose(hull.ship);
    cue('pick');
    return true;
  }
  const rotateKey = rotateKeyAction(state, actions.rotate, cue);
  return {
    hold,
    activate(cell: string) {
      if (!turn(cell)) actions.place(cell);
    },
    rotateKey(key: string, cell: string) {
      if (state.props.locked) return false;
      if (key === ' ' && hold(cell)) return true;
      if (key.toLowerCase() === 'r' && turn(cell)) return true;
      const hull = draftShipAt(state.draft(), cell);
      if (key === 'Delete' && hull) {
        actions.choose(hull.ship);
        state.props.onChange(
          encodeDraft(removeFromDraft(state.draft(), hull.ship))
        );
        return true;
      }
      return rotateKey(key);
    },
  };
}

function rotateKeyAction(
  state: SetupState,
  rotate: () => void,
  cue: UiCuePort
) {
  return (key: string) => {
    if (key.toLowerCase() !== 'r') return false;
    if (!state.props.locked && state.selected() !== null) cue('tick');
    rotate();
    return true;
  };
}

function pickupAction(
  state: SetupState,
  cue: UiCuePort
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
              state.setDrag(preview);
              if (!preview) state.setHovered(null);
            },
            place: placeDragged(state, cue),
          },
          cell
        );
}

function createSetupCells(
  props: GameSetupBoardProps,
  draft: Accessor<Draft>,
  selected: Accessor<ShipId | null>,
  preview: Accessor<PlacementPreview | null>
): Accessor<readonly CellGridCell[]> {
  const chart = createMemo(() =>
    CELLS.map((cell) =>
      setupCell(cell, {
        draft: draft(),
        selected: selected(),
        enabled: !props.locked,
      })
    )
  );
  return createMemo(() => previewCells(chart(), preview()));
}

function createPlacementAt(
  { props, selected, draft, orientation }: SetupState,
  hovered: Accessor<string | null>
) {
  return createMemo(() => {
    const ship = selected();
    const bow = hovered();
    if (
      props.locked ||
      ship === null ||
      bow === null ||
      draftShipAt(draft(), bow)
    )
      return null;
    return previewPlacement(draft(), ship, { bow, orientation: orientation() });
  });
}
function guidance(
  { selected, draft, orientation }: SetupState,
  drag: PlacementPreview | null,
  placing: PlacementPreview | null,
  hovered: string | null
) {
  const ship = selected();
  if (ship && draft().has(ship))
    return {
      text: t`${shipName(ship)} selected.`,
      hint: t`Tap water to move. Hold the ship again to return it to port.`,
    };
  return (
    (!drag && placing?.valid === false
      ? previewRefusal(draft(), selected(), hovered, orientation())
      : null) ?? placementInstruction(selected(), orientation())
  );
}
export function createSetupController(
  props: GameSetupBoardProps
): SetupController {
  const cue = useUiCue();
  const gameCues = useGameCuePort();
  const draft = createMemo(() => parseDraft(props.setup));
  const [chosen, setChosen] = createSignal<ShipId | null>(null);
  const [orientation, setOrientation] = createSignal<Orientation>('h');
  const [hovered, setHovered] = createSignal<string | null>(null);
  const [refusal, setRefusal] = createSignal<string | null>(null);
  const [drag, setDrag] = createSignal<PlacementPreview | null>(null);
  const selected = createMemo(
    () => chosen() ?? unplacedShips(draft())[0] ?? null
  );
  const state: SetupState = {
    props,
    draft,
    selected,
    orientation,
    setChosen,
    setOrientation,
    setRefusal,
    setDrag,
    setHovered,
  };
  const placing = createPlacementAt(state, hovered);
  const actions = setupActions(state, gameCues);
  const activePreview = () => drag() ?? placing();
  const cells = createSetupCells(props, draft, selected, activePreview);
  const placed = createMemo(() =>
    draftShipOverlays(draft(), selected(), props.testId)
  );
  const ships = createMemo(() =>
    withPlacementPreview(placed(), activePreview())
  );
  const status = createMemo(() =>
    statusText(draft(), selected(), orientation())
  );
  return {
    ...actions,
    ...hullActions(state, actions, gameCues, cue),
    pickup: pickupAction(state, cue),
    draft,
    selected,
    orientation,
    refusal,
    cells,
    ships,
    status,
    instruction: () => guidance(state, drag(), placing(), hovered()),
    preview: setHovered,
  };
}
