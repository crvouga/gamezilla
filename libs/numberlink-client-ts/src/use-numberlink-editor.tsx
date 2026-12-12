import type { PuzzleEditorProps } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import { decodeNumberlinkDraft } from '@libs/numberlink-shared-ts/numberlink-definition';
import type {
  Cell,
  EndpointPair,
  NumberlinkDefinition,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { type Accessor, createMemo, createSignal } from 'solid-js';
import {
  movedNumberlinkEndpoint,
  replaceNumberlinkPair,
  resizedNumberlinkBoard,
  withNewNumberlinkPair,
} from './numberlink-editor-actions';
import { createTerrainTools } from './numberlink-terrain-tools';

function createEndpointSelection(board: Accessor<NumberlinkDefinition | null>) {
  const [selected, setSelected] = createSignal((before?: string): string => {
    const pairs = board()?.pairs ?? [];
    return pairs.some((current) => current.id === before)
      ? (before ?? '')
      : (pairs[0]?.id ?? '');
  });
  const [endpoint, setEndpoint] = createSignal<0 | 1>(0);
  const pair = createMemo(() =>
    board()?.pairs.find((current) => current.id === selected())
  );
  return { selected, setSelected, endpoint, setEndpoint, pair };
}

type EndpointSelection = ReturnType<typeof createEndpointSelection>;

type DraftChange = (
  next: NumberlinkDefinition | null,
  refusal: string
) => boolean;

function createEndpointRemoval(
  board: Accessor<NumberlinkDefinition | null>,
  change: DraftChange
) {
  return {
    remove(id: string): void {
      const current = board();
      if (current !== null)
        change(
          {
            ...current,
            pairs: current.pairs.filter((entry) => entry.id !== id),
          },
          ''
        );
    },
    clear(): void {
      const current = board();
      if (current !== null) change({ ...current, pairs: [] }, '');
    },
  };
}

function createBoardSizing(
  board: Accessor<NumberlinkDefinition | null>,
  change: DraftChange
) {
  const { t } = useLingui();
  return {
    resize(axis: 'width' | 'height', size: number): void {
      const current = board();
      if (current === null) return;
      change(
        resizedNumberlinkBoard(current, {
          width: axis === 'width' ? size : current.width,
          height: axis === 'height' ? size : current.height,
        }),
        t`Move endpoints inside the smaller board before resizing it.`
      );
    },
  };
}

function endpointAt(board: NumberlinkDefinition | null, index: number) {
  if (!board) return;
  for (const pair of board.pairs) {
    const end = pair.endpoints.findIndex(
      (c) => c.y * board.width + c.x === index
    );
    if (end === 0 || end === 1) return { pair, end } as const;
  }
  return undefined;
}

function createEndpointPlacement(
  board: Accessor<NumberlinkDefinition | null>,
  change: DraftChange,
  selection: EndpointSelection
) {
  const { t } = useLingui();
  const cue = useUiCue();
  return {
    place(index: number, source?: number): void {
      const current = board();
      const hit = endpointAt(current, source ?? index);
      if (hit) {
        selection.setSelected(hit.pair.id);
        selection.setEndpoint(hit.end);
        if (source === undefined) return;
      }
      const chosen = hit?.pair ?? selection.pair();
      const end = hit?.end ?? selection.endpoint();
      if (current === null || chosen === undefined) return;
      const cell = {
        x: index % current.width,
        y: Math.floor(index / current.width),
      };
      const moved = change(
        movedNumberlinkEndpoint(current, chosen, end, cell),
        t`This cell already has an endpoint. Choose an empty cell.`
      );
      if (moved) {
        cue('drop-accepted');
        selection.setEndpoint(end === 0 ? 1 : 0);
      } else cue('drop-rejected');
    },
  };
}

export type NumberlinkEditorInputs = PuzzleEditorProps & {
  readonly createId: () => string;
};

function createAddition(
  board: Accessor<NumberlinkDefinition | null>,
  props: NumberlinkEditorInputs,
  selection: EndpointSelection,
  change: DraftChange
) {
  return (first: Cell, second: Cell) => {
    const current = board();
    if (!current || props.disabled) return;
    const id = props.createId();
    change(withNewNumberlinkPair(current, id, [first, second]), '');
    selection.setSelected(id);
    selection.setEndpoint(0);
  };
}
export function useNumberlinkEditor(props: NumberlinkEditorInputs) {
  const [error, setError] = createSignal<string | null>(null);
  const board = createMemo(() => {
    const parsed = decodeNumberlinkDraft(props.definition);
    return parsed.valid ? parsed.value : null;
  });
  const selection = createEndpointSelection(board);
  const change = (
    next: NumberlinkDefinition | null,
    refusal: string
  ): boolean => {
    if (props.disabled) return false;

    setError(next === null ? refusal : null);
    if (next !== null) props.onChange(JSON.stringify(next));
    return next !== null;
  };
  const editPair = (next: EndpointPair): void => {
    const current = board();
    if (current !== null) change(replaceNumberlinkPair(current, next), '');
  };
  const placement = createEndpointPlacement(board, change, selection);
  const [removing, setRemoving] = createSignal<string | null>(null);
  const tools = createTerrainTools(
    board,
    change,
    placement.place,
    createAddition(board, props, selection, change)
  );
  return {
    board,
    pair: selection.pair,
    endpoint: selection.endpoint,
    error,
    editPair,
    ...createBoardSizing(board, change),
    removing,
    setRemoving,
    move: placement.place,
    tools,
    place(index: number) {
      if (props.disabled) return;
      setError(null);
      const hit = endpointAt(board(), index);
      if (hit && tools.tool() === 'erase') setRemoving(hit.pair.id);
      else tools.place(index);
    },
    ...createEndpointRemoval(board, change),
  };
}
