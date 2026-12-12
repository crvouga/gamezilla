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
): SetupGuidance {
  if (selected === null)
    return {
      text: '',
      hint: t`Drag a ship to move it, or choose it to rotate or remove it.`,
    };
  const name = shipName(selected);
  const length = shipLength(selected);
  const direction = orientationName(orientation);
  return {
    text: t`${name}: ${length} cells ${direction}.`,
    hint: t`Tap its first cell to place it or drag to preview placement.`,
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
      state.setOrientation(next);
      gameCues.play('ship-rotate');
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

function rotateKeyAction(
  state: SetupState,
  rotate: () => void,
  cue: UiCuePort
): SetupController['rotateKey'] {
  return (key) => {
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
        enabled: !props.locked && selected() !== null,
      })
    )
  );
  return createMemo(() => previewCells(chart(), preview()));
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
  const placing = createMemo(() => {
    const ship = selected();
    const bow = hovered();
    if (props.locked || ship === null || bow === null) return null;
    return previewPlacement(draft(), ship, { bow, orientation: orientation() });
  });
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
  const actions = setupActions(state, gameCues);
  const activePreview = () => drag() ?? placing();
  const cells = createSetupCells(props, draft, selected, activePreview);
  const placed = createMemo(() => draftShipOverlays(draft(), selected()));
  const ships = createMemo(() =>
    withPlacementPreview(placed(), activePreview())
  );
  const status = createMemo(() =>
    statusText(draft(), selected(), orientation())
  );
  return {
    ...actions,
    rotateKey: rotateKeyAction(state, actions.rotate, cue),
    pickup: pickupAction(state, cue),
    draft,
    selected,
    orientation,
    refusal,
    cells,
    ships,
    status,
    instruction: () =>
      (!drag() && placing()?.valid === false
        ? previewRefusal(draft(), selected(), hovered(), orientation())
        : null) ?? placementInstruction(selected(), orientation()),
    preview: setHovered,
  };
}
