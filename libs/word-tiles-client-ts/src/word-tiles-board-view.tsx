import { parseCell } from '@libs/word-tiles-shared-ts/word-tiles-board';
import { finalScoring } from '@libs/word-tiles-shared-ts/word-tiles-play';
import type { WordTilesPosition } from '@libs/word-tiles-shared-ts/word-tiles-position';
import { t } from '@lingui/core/macro';
import { TileRack } from '@pkgs/game-board-ui-client-ts/tile-rack';
import { WordTileBoard } from '@pkgs/game-board-ui-client-ts/word-tile-board';
import {
  WordTileWorkbench,
  WordTileWorkspace,
} from '@pkgs/game-board-ui-client-ts/word-tile-workbench';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import type { GameFrameBoardSession } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextLink } from '@pkgs/ui-root-client-ts/text-link';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { createMemo, createUniqueId, For, Show } from 'solid-js';
import type { LexiconState } from './use-word-tiles-lexicon';
import { WordTilesActionRow } from './word-tiles-action-row';
import { wordTilesActions } from './word-tiles-actions';
import {
  assignBlank,
  dropTile,
  moveDraftTile,
  pressCell,
  pressChangesCandidate,
  pressTile,
  swapRackTiles,
} from './word-tiles-candidate';
import {
  boardCells,
  COLUMN_LABELS,
  createDraftCells,
  ROW_LABELS,
  rackTiles,
} from './word-tiles-cells';
import { useMoveConfirmation } from './word-tiles-confirmation';
import { createWordTilesDraft, type WordTilesDraft } from './word-tiles-draft';
import { useWordTilesLook, type WordTilesLook } from './word-tiles-look';
import {
  seatName,
  WordTilesBlankChooser,
  WordTilesInset,
  WordTilesPreviewPanel,
} from './word-tiles-panels';
import type { WordTilesPreview } from './word-tiles-preview';

function canDrag(draft: WordTilesDraft) {
  return draft.editable() && draft.candidate().exchange === null;
}

function SeatBoard(props: {
  draft: WordTilesDraft;
  position: WordTilesPosition;
  random: () => number;
}): JSX.Element {
  const boardId = createUniqueId();
  const look = useWordTilesLook();
  const cells = createDraftCells(
    () => props.position,
    () => props.draft.candidate(),
    () => props.draft.editable(),
    () => (look.showLastMove() ? props.draft.props.lastAction : null)
  );
  const tiles = createMemo(() =>
    rackTiles(props.draft.candidate(), props.draft.editable())
  );
  const board = (): JSX.Element => (
    <WordTileBoard
      dropBoardId={canDrag(props.draft) ? boardId : undefined}
      onMoveTile={(source, to) =>
        props.draft.update((c) => moveDraftTile(c, source, to))
      }
      measure="compact"
      label={t`Word board, fifteen columns and fifteen rows`}
      testId={props.draft.props.testId}
      columnLabels={COLUMN_LABELS}
      rowLabels={ROW_LABELS}
      cells={cells()}
      squareText={look.squareText()}
      showPoints={look.showPoints()}
      readOnly={!props.draft.editable()}
      canActivate={(id) => {
        const cell = parseCell(id);
        return (
          cell !== null && pressChangesCandidate(props.draft.candidate(), cell)
        );
      }}
      onActivate={(id) => {
        const cell = parseCell(id);
        if (cell !== null) props.draft.update((c) => pressCell(c, cell));
      }}
    />
  );
  return (
    <>
      <LexiconRecovery draft={props.draft} />
      <SeatWorkspace
        boardId={boardId}
        draft={props.draft}
        position={props.position}
        random={props.random}
        tiles={tiles()}
        look={look}
        board={board}
      />
    </>
  );
}

function OwnRack(props: {
  boardId: string;
  draft: WordTilesDraft;
  tiles: ReturnType<typeof rackTiles>;
  look: WordTilesLook;
}): JSX.Element {
  return (
    <TileRack
      placement={
        canDrag(props.draft)
          ? {
              boardId: props.boardId,
              swap: (id, other) =>
                props.draft.update((c) =>
                  swapRackTiles(c, Number(id), Number(other))
                ),
              place: (id, square) =>
                props.draft.update((c) => dropTile(c, id, square)),
            }
          : undefined
      }
      label={t`Your rack`}
      testId={`${props.draft.props.testId}-rack`}
      tiles={props.tiles}
      showPoints={props.look.showPoints()}
      onActivate={(id) => props.draft.update((c) => pressTile(c, Number(id)))}
    />
  );
}

type SeatWorkspaceProps = {
  boardId: string;
  draft: WordTilesDraft;
  position: WordTilesPosition;
  random: () => number;
  tiles: ReturnType<typeof rackTiles>;
  look: WordTilesLook;
  board: () => JSX.Element;
};

function SeatWorkspace(props: SeatWorkspaceProps): JSX.Element {
  const device = useSpaceSessionStatus();
  const review = () => <FinalScoring {...props} />;
  return (
    <Show
      when={props.draft.props.hand !== null}
      fallback={
        <WordTileWorkspace
          notice={review()}
          finished={props.position.ended !== null}
          rack={
            <P
              tone="secondary"
              align="center"
            >{t`Racks stay private to their players.`}</P>
          }
          board={props.board()}
        />
      }
    >
      <WordTileWorkspace
        notice={review()}
        finished={props.position.ended !== null}
        rack={
          <OwnRack
            boardId={props.boardId}
            draft={props.draft}
            tiles={props.tiles}
            look={props.look}
          />
        }
        actions={
          device?.readOnly ? undefined : (
            <WordTilesInset>
              <WordTileWorkbench>
                <LocalActions draft={props.draft} random={props.random} />
              </WordTileWorkbench>
            </WordTilesInset>
          )
        }
        feedback={
          device?.readOnly ? undefined : (
            <WordTilesInset>
              <WordTileWorkbench>
                <DraftControls draft={props.draft} position={props.position} />
              </WordTileWorkbench>
            </WordTilesInset>
          )
        }
        board={props.board()}
      />
    </Show>
  );
}

function DraftBoard(props: {
  draft: WordTilesDraft;
  random: () => number;
}): JSX.Element {
  const device = useSpaceSessionStatus();
  const draft = createMemo((): WordTilesDraft => {
    const source = props.draft;
    return {
      ...source,
      editable: () => !device?.readOnly && source.editable(),
      update: (change) => {
        if (!device?.readOnly && source.editable()) source.update(change);
      },
    };
  });
  return (
    <Show
      when={props.draft.position()}
      fallback={
        <Notice
          tone="warning"
          dataSet={{ testid: `${props.draft.props.testId}-unreadable` }}
        >
          <StackVertical gap="sm">
            <P role="alert">{t`This game cannot be shown by this app. Check your app version, install an available update, then reopen this game.`}</P>
            <TextLink
              href="/more/about"
              variant="standalone"
              testId={`${props.draft.props.testId}-app-info`}
            >{t`Check app version`}</TextLink>
          </StackVertical>
        </Notice>
      }
    >
      {(position) => (
        <SeatBoard
          draft={draft()}
          position={position()}
          random={props.random}
        />
      )}
    </Show>
  );
}

function DraftControls(props: {
  draft: WordTilesDraft;
  position: WordTilesPosition;
}): JSX.Element {
  const testId = () => props.draft.props.testId;
  return (
    <Show
      when={props.draft.props.hand !== null && props.draft.position() !== null}
    >
      <StackVertical gap="xs">
        <Show when={props.draft.candidate().blankAt !== null}>
          <WordTilesBlankChooser
            testId={testId()}
            cells={boardCells(props.position, props.draft.candidate(), false)}
            index={props.draft.candidate().blankAt ?? 0}
            summary={t`Scores: ${props.position.scores
              .map((score, index) => `${seatName(index)} ${score}`)
              .join(', ')}`}
            onCancel={() =>
              props.draft.update((c) =>
                c.blankAt === null ? c : pressCell(c, c.blankAt)
              )
            }
            onChoose={(letter) =>
              props.draft.update((c) => assignBlank(c, letter))
            }
          />
        </Show>
        <Show
          when={
            props.draft.editable() &&
            props.draft.candidate().blankAt === null &&
            props.draft.preview()
          }
        >
          {(preview) => (
            <WordTilesPreviewPanel
              preview={waitingPreview(props.draft, preview())}
              testId={testId()}
            />
          )}
        </Show>
      </StackVertical>
    </Show>
  );
}

function waitingPreview(
  draft: WordTilesDraft,
  preview: WordTilesPreview
): WordTilesPreview {
  const candidate = draft.candidate();
  return !draft.props.interactive &&
    candidate.placed.length === 0 &&
    candidate.exchange === null
    ? {
        kind: 'none',
        playable: false,
        prompt: true,
        message: t`Plan your next word while you wait.`,
      }
    : preview;
}

type WordTilesSession = Required<GameFrameBoardSession<JSX.Element>>;

export type WordTilesSessionInputs = {
  readonly lexicon: WordTilesDraft['lexicon'];
  readonly random: () => number;
};

export function createWordTilesSession(
  props: GameBoardProps,
  inputs: WordTilesSessionInputs
): WordTilesSession {
  const draft = createWordTilesDraft(props, inputs.lexicon);
  return {
    Board: () => <DraftBoard draft={draft} random={inputs.random} />,
    actions: () => [],
    controls: () => null,
    line: () => null,
  };
}

export type WordTilesBoardViewProps = GameBoardProps & {
  /** The word list the position pins: loading, ready, or unavailable. */
  readonly lexicon: LexiconState;
  readonly onRetryLexicon: () => void;
  /** Shuffles the rack. */
  readonly random: () => number;
};

/**
 * The whole Word Tiles session as one board, presentational: the board,
 * the seat's rack (or a watcher's note), the draft's preview and blank
 * chooser, and its actions. `WordTilesBoard` loads the word list and
 * supplies the shuffle.
 */
export function WordTilesBoardView(
  props: WordTilesBoardViewProps
): JSX.Element {
  const session = createWordTilesSession(props, {
    lexicon: {
      state: () => props.lexicon,
      retry: () => props.onRetryLexicon(),
    },
    random: () => props.random(),
  });
  return <session.Board />;
}

function LexiconRecovery(props: { draft: WordTilesDraft }): JSX.Element {
  return (
    <ToastStack placement="top" persistent>
      <Show when={props.draft.lexicon.state().status === 'unavailable'}>
        <Notice tone="warning">
          <P role="status">{t`The word list could not load. Your draft is kept. Reload it to preview words, or play for the game to check them.`}</P>
          <StackHorizontal gap="sm">
            <Button
              title={t`Reload word list`}
              variant="outline"
              dataSet={{ testid: `${props.draft.props.testId}-lexicon-retry` }}
              onClick={props.draft.lexicon.retry}
            />
          </StackHorizontal>
        </Notice>
      </Show>
    </ToastStack>
  );
}

function LocalActions(props: {
  draft: WordTilesDraft;
  random: () => number;
}): JSX.Element {
  const confirmation = useMoveConfirmation({
    testId: () => props.draft.props.testId,
    playSummary: () => props.draft.preview()?.message ?? '',
  });
  return (
    <>
      <WordTilesActionRow
        testId={props.draft.props.testId}
        actions={wordTilesActions(props.draft, props.random)
          .filter(
            (action) =>
              action.id !== 'submit' ||
              props.draft.candidate().exchange === null
          )
          .map((action) => ({
            id: action.id,
            label: action.label,
            testId: `${props.draft.props.testId}-${action.id}`,
            onPress: confirmation.guard(action.id, action.run),
            disabled: !action.enabled,
            emphasis: action.emphasis,
          }))}
      />
      <confirmation.Dialog />
    </>
  );
}

function FinalScoring(props: SeatWorkspaceProps) {
  const scores = createMemo(() =>
    finalScoring(props.position, props.draft.props.lastAction)
  );
  return (
    <Show when={scores().length}>
      <WordTilesInset>
        <StackVertical gap="xs" paddingY="sm">
          <P variant="bodyBold">{t`Final scoring`}</P>
          <P variant="caption" tone="secondary">
            {props.position.ended === 'out'
              ? t`Unplayed points go to the player who emptied their rack.`
              : t`After six scoreless turns, each player loses the points left on their rack.`}
          </P>
          <For each={scores()}>
            {(score, index) => (
              <P>
                {seatName(index())} · {score.before}{' '}
                {score.adjustment < 0 ? '−' : '+'} {Math.abs(score.adjustment)}{' '}
                = {score.total}
              </P>
            )}
          </For>
        </StackVertical>
      </WordTilesInset>
    </Show>
  );
}
