import type { PuzzleEditorProps } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import { decodeNumberlinkDraft } from '@libs/numberlink-shared-ts/numberlink-definition';
import type {
  EndpointPair,
  NumberlinkDefinition,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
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

function createPairAddition(
  props: NumberlinkEditorInputs,
  board: Accessor<NumberlinkDefinition | null>,
  change: DraftChange,
  selection: Pick<EndpointSelection, 'setSelected' | 'setEndpoint'>
) {
  const { t } = useLingui();
  return {
    add(): void {
      const current = board();
      if (current === null || props.disabled) return;
      const id = props.createId();
      change(
        withNewNumberlinkPair(current, id),
        t`There are no two open cells. Enlarge the board or remove a pair first.`
      );
      selection.setSelected(id);
      selection.setEndpoint(0);
    },
  };
}

function createEndpointPlacement(
  board: Accessor<NumberlinkDefinition | null>,
  change: DraftChange,
  selection: Pick<EndpointSelection, 'pair' | 'endpoint' | 'setEndpoint'>
) {
  const { t } = useLingui();
  return {
    place(index: number): void {
      const current = board();
      const chosen = selection.pair();
      if (current === null || chosen === undefined) return;
      const cell = {
        x: index % current.width,
        y: Math.floor(index / current.width),
      };
      const moved = change(
        movedNumberlinkEndpoint(current, chosen, selection.endpoint(), cell),
        t`This cell already has an endpoint. Choose an empty cell.`
      );
      if (moved) selection.setEndpoint((end) => (end === 0 ? 1 : 0));
    },
  };
}

export type NumberlinkEditorInputs = PuzzleEditorProps & {
  readonly createId: () => string;
};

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
  const tools = createTerrainTools(
    board,
    change,
    createEndpointPlacement(board, change, selection).place
  );
  return {
    board,
    pair: selection.pair,
    selected: selection.selected,
    setSelected: selection.setSelected,
    endpoint: selection.endpoint,
    setEndpoint: selection.setEndpoint,
    error,
    change,
    editPair,
    ...createBoardSizing(board, change),
    ...createPairAddition(props, board, change, selection),
    tools,
    place: tools.place,
    ...createEndpointRemoval(board, change),
  };
}
