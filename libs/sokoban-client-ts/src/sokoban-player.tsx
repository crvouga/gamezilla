import {
  type PuzzlePlayerProps,
  type PuzzlePreviewProps,
  usePuzzleLibraryNavigation,
} from '@libs/game-puzzle-client-ts/puzzle-content-client';
import { decodeSokobanBoard } from '@libs/sokoban-shared-ts/sokoban-definition';
import {
  decodeSokobanPosition,
  sokobanComplete,
} from '@libs/sokoban-shared-ts/sokoban-position';
import type {
  SokobanBoard,
  SokobanPosition,
} from '@libs/sokoban-shared-ts/sokoban-types';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { DirectionPad } from '@pkgs/ui-root-client-ts/direction-pad';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';

import { TileBoard } from '@pkgs/ui-root-client-ts/tile-board';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { createMemo, createUniqueId, Match, Show, Switch } from 'solid-js';
import { createSokobanSteering } from './create-sokoban-steering';
import { createSokobanTiles, sokobanPieces } from './sokoban-board-view';
import {
  type SokobanFeedback,
  SokobanRefusal,
  SokobanStatus,
} from './sokoban-feedback';
import { SokobanPlayBoard } from './sokoban-play-board';
import { useSokobanWords } from './use-sokoban-words';

function Steering(props: {
  tour: boolean;
  board: SokobanBoard;
  position: SokobanPosition;
  disabled: boolean;
  onAction: (action: string) => void;
  onReturnToLibrary: (() => void) | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const mode = useLayoutMode();
  const help = createUniqueId();
  const steering = createSokobanSteering({
    board: () => props.board,
    position: () => props.position,
    disabled: () => props.disabled,
    onAction: (action) => props.onAction(action),
  });
  const complete = () => sokobanComplete(props.board, props.position);
  const feedback = (): SokobanFeedback => {
    const refused = steering.refusal();
    if (props.disabled && steering.queueOverflow()) return { kind: 'overflow' };
    if (refused) return { kind: 'refusal', ...refused };
    if (props.disabled) return { kind: 'saving' };
    if (complete()) return { kind: 'solved' };
    return null;
  };
  return (
    <StackVertical gap="md">
      <SokobanPlayBoard
        board={props.board}
        position={props.position}
        describedBy={props.tour ? undefined : help}
        onDirection={steering.steer}
        onTile={steering.tap}
      />
      <Show
        when={!props.tour}
        fallback={<SokobanRefusal feedback={feedback()} />}
      >
        <StackHorizontal gap="md" align="start" justify="between">
          <SokobanStatus
            position={props.position}
            help={help}
            wide={mode() === 'wide'}
            feedback={feedback()}
            onReturnToLibrary={props.onReturnToLibrary}
          />
          {/* Screen width does not tell us whether a keyboard is available. */}
          <DirectionPad
            size="sm"
            layout="arrows"
            labels={{
              up: t`Move up`,
              right: t`Move right`,
              down: t`Move down`,
              left: t`Move left`,
            }}
            // Presses while a move is being kept queue, as keys do.
            disabled={false}
            testId="sokoban-move"
            onDirection={(heading) => steering.steer(heading)}
          />
        </StackHorizontal>
      </Show>
    </StackVertical>
  );
}

/** Push every crate onto a goal, with keyboard and on-screen movement controls. */
export function SokobanPlayer(props: PuzzlePlayerProps): JSX.Element {
  const openLibrary = usePuzzleLibraryNavigation();
  return <SokobanPlayerView {...props} onReturnToLibrary={openLibrary} />;
}

/** Board presentation; navigation is supplied by the production player container. */
export function SokobanPlayerView(
  props: PuzzlePlayerProps & {
    readonly tour?: boolean;
    readonly onReturnToLibrary: () => void;
  }
): JSX.Element {
  const { t } = useLingui();
  // Primitive inputs: a re-delivered row with the same text keeps the board.
  const definition = createMemo(() => props.definition);
  const state = createMemo(() => props.state);
  const board = createMemo(() => decodeSokobanBoard(definition()));
  const input = createMemo(() => {
    const decoded = board();
    if (!decoded.valid) return null;
    const position = decodeSokobanPosition(decoded.value, state());
    return position.valid
      ? { board: decoded.value, position: position.value }
      : null;
  });
  return (
    <Show
      when={input()}
      fallback={
        <Notice tone="error" dataSet={{ testid: 'sokoban-unreadable' }}>
          {/* Names the one way out the screen offers, or offers ours. */}
          <Switch
            fallback={
              <Trans>
                This puzzle cannot be opened. Choose another puzzle.
              </Trans>
            }
          >
            <Match when={props.context?.kind === 'pack'}>
              <Trans>
                This puzzle cannot be opened. Choose another from Pack overview.
              </Trans>
            </Match>
            <Match when={props.context?.kind === 'playtest'}>
              <Trans>
                This draft cannot be opened. Go back to the builder to fix it.
              </Trans>
            </Match>
          </Switch>
          <Show when={props.context?.shellOffersWayOn !== true}>
            <Button title={t`More puzzles`} onClick={props.onReturnToLibrary} />
          </Show>
        </Notice>
      }
    >
      {(value) => (
        <Steering
          tour={props.tour === true}
          board={value().board}
          position={value().position}
          disabled={props.disabled}
          onAction={props.onAction}
          // The screen's own way on (pack or playtest) replaces ours.
          onReturnToLibrary={
            props.context?.shellOffersWayOn === true
              ? undefined
              : props.onReturnToLibrary
          }
        />
      )}
    </Show>
  );
}

/** The board as built, pieces where they start; draft boards may be incomplete. */
export function SokobanPreview(props: PuzzlePreviewProps): JSX.Element {
  const { t } = useLingui();
  const words = useSokobanWords();
  const board = createMemo(() => {
    const decoded = decodeSokobanBoard(props.definition);
    return decoded.valid ? decoded.value : null;
  });
  return (
    <Show when={board()}>
      {(value) => {
        const pieces = () => ({
          worker: value().worker,
          crates: value().crates,
        });
        return (
          <TileBoard
            label={t`Sokoban board preview`}
            testId="sokoban-preview"
            columns={value().width}
            rows={value().height}
            tiles={createSokobanTiles(value(), words)(pieces())}
            pieces={sokobanPieces(value(), pieces())}
            disabled
          />
        );
      }}
    </Show>
  );
}
