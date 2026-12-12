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
import {
  DirectionPad,
  type DirectionPadHeading,
  useDirectionPadKeyboard,
} from '@pkgs/game-board-ui-client-ts/direction-pad';
import { TileBoard } from '@pkgs/game-board-ui-client-ts/tile-board';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { warehouseArt } from '@pkgs/sokoban-board-client-ts/piece';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { LayoutGridIcon } from '@pkgs/ui-root-client-ts/icons';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Show, Switch } from 'solid-js';
import { createSokobanSteering } from './create-sokoban-steering';
import { createSokobanTiles, sokobanPieces } from './sokoban-board-view';
import {
  type SokobanFeedback,
  SokobanLive,
  SokobanRefusal,
} from './sokoban-feedback';
import { SokobanPlayBoard } from './sokoban-play-board';
import {
  holdToRepeat,
  largeBoardView,
  moveButtons,
  tapToStep,
} from './sokoban-preferences';
import { useSokobanWords } from './use-sokoban-words';

type SteeringState = ReturnType<typeof createSokobanSteering>;

const SOKOBAN_PAD_KEYS: Readonly<Record<DirectionPadHeading, string>> = {
  up: 'W',
  left: 'A',
  down: 'S',
  right: 'D',
};

function steeringFeedback(
  steering: SteeringState,
  disabled: boolean
): SokobanFeedback {
  const refused = steering.refusal();
  if (disabled && steering.queueOverflow()) return { kind: 'overflow' };
  if (refused) return { kind: 'refusal', ...refused };
  return null;
}

function MovePad(props: {
  readonly steering: SteeringState;
  readonly activeHeadings: ReadonlySet<DirectionPadHeading>;
  readonly repeat: boolean;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <DirectionPad
      size="xl"
      layout="arrows"
      repeat={props.repeat}
      keyHints={SOKOBAN_PAD_KEYS}
      activeHeadings={props.activeHeadings}
      labels={{
        up: t`Move up`,
        right: t`Move right`,
        down: t`Move down`,
        left: t`Move left`,
      }}
      disabled={false}
      testId="sokoban-move"
      onDirection={(heading, repeated) =>
        props.steering.steer(heading, repeated)
      }
    />
  );
}

function SteeringPad(props: {
  readonly steering: SteeringState;
  readonly activeHeadings: ReadonlySet<DirectionPadHeading>;
}): JSX.Element {
  const repeatOnHold = holdToRepeat.use();
  return (
    <Show
      when={repeatOnHold()}
      fallback={<MovePad {...props} repeat={false} />}
    >
      <MovePad {...props} repeat />
    </Show>
  );
}

function Steering(props: {
  tour: boolean;
  board: SokobanBoard;
  position: SokobanPosition;
  disabled: boolean;
  onAction: (action: string) => void;
}): JSX.Element {
  const device = useSpaceSessionStatus();
  const active = createMemo(() => !props.tour && !device?.readOnly);
  const steering = createSokobanSteering({
    readOnly: () => !!device?.readOnly,
    board: () => props.board,
    position: () => props.position,
    disabled: () => props.disabled,
    onAction: (action) => props.onAction(action),
  });
  const activeHeadings = useDirectionPadKeyboard({
    enabled: active,
    boardTestId: 'sokoban-board',
    onDirection: steering.steer,
  });
  const showButtons = moveButtons.use();
  const stepOnTap = tapToStep.use();
  const boardView = largeBoardView.use();
  const pad = () => (
    <SteeringPad steering={steering} activeHeadings={activeHeadings()} />
  );
  return (
    <>
      <SokobanLive
        position={props.position}
        complete={sokobanComplete(props.board, props.position)}
      />
      <SokobanPlayBoard
        board={props.board}
        position={props.position}
        onDirection={steering.steer}
        startCloser={boardView() === 'closer'}
        focusOnEntry={active()}
        feedback={
          <SokobanRefusal
            feedback={steeringFeedback(steering, props.disabled)}
          />
        }
        pad={active() && showButtons() ? pad : undefined}
        onTile={(index) => {
          if (stepOnTap()) steering.tap(index);
        }}
      />
    </>
  );
}

/** Push every crate onto a goal, with keyboard and on-screen movement controls. */
export function SokobanPlayer(props: PuzzlePlayerProps): JSX.Element {
  const openLibrary = usePuzzleLibraryNavigation();
  return <SokobanPlayerView {...props} onReturnToLibrary={openLibrary} />;
}

function UnopenableNotice(props: {
  readonly context: PuzzlePlayerProps['context'];
  readonly onReturnToLibrary: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Notice tone="error" dataSet={{ testid: 'sokoban-unreadable' }}>
      <Switch
        fallback={
          <Trans>This puzzle cannot be opened. Choose another puzzle.</Trans>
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
        <Button
          title={t`More puzzles`}
          icon={LayoutGridIcon}
          onClick={props.onReturnToLibrary}
        />
      </Show>
    </Notice>
  );
}

/** Board presentation; navigation is supplied by the production player container. */
export function SokobanPlayerView(
  props: PuzzlePlayerProps & {
    readonly tour?: boolean;
    readonly onReturnToLibrary: () => void;
  }
): JSX.Element {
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
        <UnopenableNotice
          context={props.context}
          onReturnToLibrary={props.onReturnToLibrary}
        />
      }
    >
      {(value) => (
        <Steering
          tour={props.tour === true}
          board={value().board}
          position={value().position}
          disabled={props.disabled}
          onAction={props.onAction}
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
    <Show
      when={board()}
      fallback={
        <Notice tone="error" dataSet={{ testid: 'sokoban-preview-unreadable' }}>
          {t`This puzzle cannot be shown.`}
        </Notice>
      }
    >
      {(value) => {
        const pieces = () => ({
          worker: value().worker,
          crates: value().crates,
        });
        return (
          <TileBoard
            boardTheme="warehouse"
            label={t`Sokoban board preview`}
            testId="sokoban-preview"
            size="fill"
            columns={value().width}
            rows={value().height}
            tiles={createSokobanTiles(value(), words)(pieces())}
            pieces={sokobanPieces(value(), pieces()).map((piece) => ({
              ...piece,
              art: warehouseArt[piece.tone],
            }))}
            disabled
          />
        );
      }}
    </Show>
  );
}
