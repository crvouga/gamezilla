import type {
  PuzzlePlayerProps,
  PuzzlePreviewProps,
} from '@libs/game-puzzle-client-ts/puzzle-content-client';
import { decodeNumberlinkDefinition } from '@libs/numberlink-shared-ts/numberlink-definition';
import {
  decodeNumberlinkState,
  numberlinkComplete,
} from '@libs/numberlink-shared-ts/numberlink-state';
import type {
  NumberlinkDefinition,
  NumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { createNumberlinkDrawing } from './create-numberlink-drawing';
import { NumberlinkBoard } from './numberlink-board';
import {
  finishAtEndPreference,
  flashBlockedPreference,
  showCutPathsPreference,
} from './numberlink-preferences';
import { NumberlinkRecovery } from './numberlink-recovery';

function Drawing(props: {
  definition: NumberlinkDefinition;
  state: NumberlinkState;
  disabled: boolean;
  onAction: (action: string) => void;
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
  return (
    <NumberlinkBoard
      definition={props.definition}
      state={drawing.preview()}
      severed={showCutPaths() ? drawing.severed() : undefined}
      drawingPair={drawing.gesture()?.pairId}
      rejected={flashBlocked() ? drawing.rejected() : undefined}
      disabled={props.disabled}
      onTraceStart={drawing.begin}
      onTraceMove={drawing.extend}
      onTraceEnd={drawing.finish}
      onTraceCancel={drawing.cancel}
      onActivate={drawing.activate}
      onNavigate={drawing.extend}
      onCellKey={drawing.key}
    />
  );
}

function createNumberlinkInput(props: PuzzlePlayerProps) {
  const definition = createMemo(() => props.definition);
  const serializedState = createMemo(() => props.state);
  return createMemo(() => {
    const board = decodeNumberlinkDefinition(definition());
    if (!board.valid) return null;
    const state = decodeNumberlinkState(board.value, serializedState());
    return state.valid ? { definition: board.value, state: state.value } : null;
  });
}

/** Join matching numbered endpoints while filling the board with paths. */
export function NumberlinkPlayer(props: PuzzlePlayerProps): JSX.Element {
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
          disabled={props.disabled}
          onAction={props.onAction}
        />
      )}
    </Show>
  );
}

/** Under the attempt's commands while the puzzle is open: removing a whole path. */
export function NumberlinkSupport(props: PuzzlePlayerProps): JSX.Element {
  const input = createNumberlinkInput(props);
  const open = () => {
    const value = input();
    return value !== null &&
      !props.disabled &&
      !numberlinkComplete(value.definition, value.state)
      ? value
      : null;
  };
  return (
    <Show when={open()}>
      {(value) => (
        <NumberlinkRecovery
          definition={value().definition}
          state={value().state}
          onAction={props.onAction}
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
    <Show when={input()}>
      {(board) => (
        <NumberlinkBoard definition={board()} state={{ paths: [] }} disabled />
      )}
    </Show>
  );
}
