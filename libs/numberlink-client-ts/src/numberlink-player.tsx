import type {
  PuzzlePlayerProps,
  PuzzlePreviewProps,
} from '@libs/game-puzzle-client-ts/puzzle-content-client';
import { parseNumberlinkAction } from '@libs/numberlink-shared-ts/numberlink-action';
import { decodeNumberlinkDefinition } from '@libs/numberlink-shared-ts/numberlink-definition';
import { severedTails } from '@libs/numberlink-shared-ts/numberlink-drawing';
import {
  applyNumberlinkAction,
  decodeNumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-state';
import type {
  NumberlinkDefinition,
  NumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, Show } from 'solid-js';
import { createNumberlinkDrawing } from './create-numberlink-drawing';
import { NumberlinkBoard } from './numberlink-board';
import {
  finishAtEndPreference,
  flashBlockedPreference,
  showCutPathsPreference,
} from './numberlink-preferences';

function createRemoteDrawing(props: {
  definition: NumberlinkDefinition;
  state: NumberlinkState;
  pathPreview: PuzzlePlayerProps['pathPreview'];
}) {
  return createMemo(() => {
    const text = props.pathPreview?.action;
    if (text == null) return null;
    const action = parseNumberlinkAction(text);
    if (action === null || action.cells.length === 0) return null;
    const preview = applyNumberlinkAction(
      props.definition,
      props.state,
      action
    );
    return preview.valid
      ? { pairId: action.pairId, state: preview.value }
      : null;
  });
}

function Drawing(props: {
  definition: NumberlinkDefinition;
  state: NumberlinkState;
  disabled: boolean;
  onAction: (action: string) => void;
  pathPreview: PuzzlePlayerProps['pathPreview'];
}): JSX.Element {
  const finishAtEnd = finishAtEndPreference.use();
  const showCutPaths = showCutPathsPreference.use();
  const flashBlocked = flashBlockedPreference.use();
  const drawing = createNumberlinkDrawing({
    definition: () => props.definition,
    state: () => props.state,
    disabled: () => props.disabled,
    finishAtEnd,
    onAction: (action) => props.onAction(JSON.stringify(action)),
  });
  createEffect(drawing.gesture, (action) => {
    props.pathPreview?.show(
      action === null ? null : () => JSON.stringify(action)
    );
  });
  const remote = createRemoteDrawing(props);
  const severed = createMemo(() => {
    if (!showCutPaths()) return undefined;
    const preview = remote();
    return preview === null
      ? drawing.severed()
      : severedTails(props.state, preview.state);
  });
  return (
    <NumberlinkBoard
      definition={props.definition}
      state={remote()?.state ?? drawing.preview()}
      severed={severed()}
      drawingPair={remote()?.pairId ?? drawing.gesture()?.pairId}
      rejected={flashBlocked() ? drawing.rejected() : undefined}
      disabled={props.disabled}
      onTraceStart={drawing.begin}
      onTraceMove={drawing.extend}
      onTraceEnd={drawing.finish}
      onTraceCancel={drawing.release}
      onActivate={drawing.activate}
      onNavigate={drawing.extend}
      traceFocus={drawing.traceFocus}
      onCellKey={drawing.key}
    />
  );
}

function createNumberlinkInput(props: PuzzlePlayerProps) {
  const definition = createMemo(() =>
    decodeNumberlinkDefinition(props.definition)
  );
  const serializedState = createMemo(() => props.state);
  return createMemo(() => {
    const board = definition();
    if (!board.valid) return null;
    const state = decodeNumberlinkState(board.value, serializedState());
    return state.valid ? { definition: board.value, state: state.value } : null;
  });
}

/** Join matching numbered endpoints while filling the board with paths. */
export function NumberlinkPlayer(props: PuzzlePlayerProps): JSX.Element {
  const device = useSpaceSessionStatus();
  const disabled = createMemo(() => props.disabled || !!device?.readOnly);
  const input = createNumberlinkInput(props);
  return (
    <Show
      when={input()}
      fallback={
        <Notice tone="error">
          <Trans>
            This puzzle cannot be opened. Return to its overview and choose a
            saved edition.
          </Trans>
        </Notice>
      }
    >
      {(value) => (
        <Drawing
          definition={value().definition}
          state={value().state}
          disabled={disabled()}
          onAction={props.onAction}
          pathPreview={props.pathPreview}
        />
      )}
    </Show>
  );
}

/** Show the numbered endpoints of a Numberlink puzzle before starting it. */
export function NumberlinkPreview(props: PuzzlePreviewProps): JSX.Element {
  const input = createMemo(() => {
    const board = decodeNumberlinkDefinition(props.definition);
    return board.valid ? board.value : null;
  });
  return (
    <Show
      when={input()}
      fallback={
        <Notice
          tone="error"
          dataSet={{ testid: 'numberlink-preview-unreadable' }}
        >
          <Trans>This puzzle cannot be shown.</Trans>
        </Notice>
      }
    >
      {(board) => (
        <NumberlinkBoard definition={board()} state={{ paths: [] }} disabled />
      )}
    </Show>
  );
}
