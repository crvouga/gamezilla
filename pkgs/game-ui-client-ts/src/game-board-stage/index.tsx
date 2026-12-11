import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import precision from '../game-screen/game-screen.module.css';
import { GameStageOverlayFrame } from '../game-stage-overlay/index';
import styles from '../game-ui.module.css';
import { GameBoardPreviewContext } from './board-presentation';
import componentStyles from './game-board-stage.module.css';
import { createStageRoomFit } from './room-fit';
import { createViewportSquareFit } from './viewport-fit';

export {
  GameBoardPreviewContext,
  useGameBoardPreview,
} from './board-presentation';

export type GameBoardStageProps = {
  /** Number of participants in the game, including the viewer's seat. */
  seatCount?: number | undefined;
  /** The other players, above the board. */
  others?: JSX.Element;
  /** Whose turn it is, between the other players and the person's own strip. */
  turn?: JSX.Element;
  /** The person holding the device, over the board with the others. */
  own?: JSX.Element;
  children: JSX.Element;
  /**
   * Covers the board with additional content, such as its result.
   */
  overlay?: JSX.Element | undefined;
  /**
   * A short reason for the last move, drawn on the board. It takes no
   * space, so the board stays where it was, and it is not an alert card.
   */
  feedback?: JSX.Element | undefined;
  /** A thumbnail of the board, before there is play to show. */
  preview?: boolean | undefined;
  /** Under the thumbnail, what it is (`Board preview`). */
  previewLabel?: JSX.Element | undefined;
  /** Fit square content and its chrome on larger viewports, with a target floor. */
  viewportFit?: 'square' | undefined;
  /**
   * On one column, start at the column's edge (the game title's) instead of
   * its centre. Absent: centred.
   */
  align?: 'start' | undefined;
  /**
   * The board is a workspace that lays itself out (Word Tiles' rack, board
   * and view controls; Quoridor's board with its wall tools): never
   * narrowed to fit its room. A fixed stage gives it the same box as any
   * board, insets it from the screen's edges like the seats over it, and
   * it scrolls inside its box when taller (`data-board-workspace`).
   */
  workspace?: boolean | undefined;
  information?: JSX.Element;
  /** Tools for the current position, immediately below the board. */
  tools?: JSX.Element;
  dataSet?: ComponentDataSet | undefined;
};

function createBoardFit(
  fit: () => GameBoardStageProps['viewportFit'],
  preview: () => boolean,
  workspace: () => boolean
) {
  const [root, setRoot] = createSignal<HTMLDivElement>();
  const [surface, setSurface] = createSignal<HTMLDivElement>();
  const [content, setContent] = createSignal<HTMLDivElement>();
  const square = (): boolean => fit() === 'square' && !preview();
  const limit = createViewportSquareFit(root, square, surface, content);
  const room = createStageRoomFit(root, surface, () =>
    workspace() ? undefined : content()
  );
  const narrowed = (): boolean => {
    const roomLimit = room();
    const cell = root()?.parentElement;
    return (
      roomLimit !== undefined && !!cell && roomLimit < cell.clientWidth - 1
    );
  };
  return { setRoot, setSurface, setContent, limit, room, narrowed };
}

type StageSlot = ReturnType<typeof createScreenSlot>;

function StageSeats(props: {
  information: JSX.Element | undefined;
  others: StageSlot;
  turn: StageSlot;
  own: StageSlot;
}): JSX.Element {
  const players = () => (
    <>
      {props.others.content()}
      {props.turn.content()}
      {props.own.content()}
    </>
  );
  return (
    <Show when={props.information !== undefined} fallback={players()}>
      <Show
        when={
          props.others.present() || props.own.present() || props.turn.present()
        }
      >
        <div class={componentStyles['players']} data-game-players>
          {players()}
        </div>
      </Show>
    </Show>
  );
}

/** Fits the board and player information into the available play area. */
export function GameBoardStage(props: GameBoardStageProps): JSX.Element {
  const others = createScreenSlot(() => props.others);
  const turn = createScreenSlot(() => props.turn);
  const own = createScreenSlot(() => props.own);
  const overlay = createScreenSlot(() => props.overlay);
  const feedback = createScreenSlot(() => props.feedback);
  const preview = (): boolean => props.preview === true;
  const workspace = (): boolean => props.workspace === true;
  const { setRoot, setSurface, setContent, limit, room, narrowed } =
    createBoardFit(() => props.viewportFit, preview, workspace);
  return (
    <div
      ref={setRoot}
      class={[
        `${styles['boardStage']} ${precision['board']}`,
        {
          [componentStyles['start'] ?? '']: props.align === 'start',
        },
      ]}
      data-preview={String(props.preview === true)}
      data-seat-count={props.seatCount}
      data-viewport-fit={props.viewportFit}
      style={{
        '--game-board-fit': limit() === undefined ? undefined : `${limit()}px`,
        '--game-board-room': room() === undefined ? undefined : `${room()}px`,
      }}
      data-game-board-stage
      data-board-narrowed={narrowed() ? 'true' : undefined}
      data-board-workspace={workspace() ? 'true' : undefined}
      {...dataAttrs({ component: 'GameBoardStage', ...props.dataSet })}
    >
      <StageSeats
        information={props.information}
        others={others}
        turn={turn}
        own={own}
      />
      {props.information}
      <BoardRegion
        surface={setSurface}
        content={setContent}
        preview={preview}
        overlay={overlay}
        feedback={feedback}
      >
        {props.children}
      </BoardRegion>
      <StageTools>{props.tools}</StageTools>
      <Show when={props.preview === true && props.previewLabel}>
        <p class={`${styles['previewLabel']} text textFootnote`}>
          {props.previewLabel}
        </p>
      </Show>
    </div>
  );
}

function StageTools(props: { children: JSX.Element }): JSX.Element {
  const tools = createScreenSlot(() => props.children);
  return (
    <Show when={tools.present()}>
      <div class={componentStyles['tools']} data-game-tools>
        {tools.content()}
      </div>
    </Show>
  );
}

function BoardRegion(props: {
  surface: (element: HTMLDivElement) => void;
  content: (element: HTMLDivElement) => void;
  preview: () => boolean;
  overlay: ReturnType<typeof createScreenSlot>;
  feedback: ReturnType<typeof createScreenSlot>;
  children: JSX.Element;
}): JSX.Element {
  return (
    <div
      ref={props.surface}
      class={`${styles['board']} ${componentStyles['region']}`}
      data-game-board
      data-has-feedback={props.feedback.present() ? 'true' : undefined}
    >
      <div
        ref={props.content}
        class={[
          componentStyles['content'],
          { relative: props.overlay.present() },
        ]}
        data-game-board-content
      >
        <GameBoardPreviewContext value={props.preview}>
          {props.children}
        </GameBoardPreviewContext>
        <Show when={props.overlay.present()}>
          <GameStageOverlayFrame>
            {props.overlay.content()}
          </GameStageOverlayFrame>
        </Show>
      </div>
      <Show when={props.feedback.present()}>
        <div class={componentStyles['feedback']}>
          {props.feedback.content()}
        </div>
      </Show>
    </div>
  );
}
