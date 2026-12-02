import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useScreenFocus } from '@pkgs/ui-root-client-ts/screen-focus';
import { ScreenIntro } from '@pkgs/ui-root-client-ts/screen-intro';
import styles from '@pkgs/ui-root-client-ts/screen-layouts.module.css';
import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import own from './puzzle-screen.module.css';

export type PuzzleScreenProps = {
  screenId: string;
  /** Width-driven boards precede coaching on phones and scroll rather than shrink. */
  boardSizing?: 'fit' | 'width' | undefined;
  /**
   * The screen's title, as every game screen opens (`ScreenIntro`): above
   * the board and its panel when wide, at the top of a phone's column, so
   * the mode is named on every size.
   */
  title?: JSX.Element | undefined;
  /**
   * Short facts on the title's own line, after it (the run so far, as
   * `StatPill`s), as a game screen's title carries its facts; they wrap
   * under the title only when the line is too short.
   */
  facts?: JSX.Element | undefined;
  /** Feed choices and coaching stay above the play surface. */
  header?: JSX.Element | undefined;
  /**
   * One line of the puzzle's state under the coaching (the moves so far,
   * the rating a result made), in a row of one fixed height, so the board
   * under it never moves when it changes. `true` reserves the row empty.
   */
  info?: JSX.Element | undefined;
  children: JSX.Element;
  /** Width / height; rectangular boards fit the same well. Defaults to 1. */
  boardAspectRatio?: number | undefined;
  legend?: JSX.Element | undefined;
  timeline?: JSX.Element | undefined;
  actions?: JSX.Element | undefined;
  /** Announcements, completion feedback, and optional dialogs. */
  overlay?: JSX.Element | undefined;
  dataSet?: ComponentDataSet | undefined;
};

function requireBoardAspectRatio(value: number | undefined): number {
  const ratio = value ?? 1;
  if (!Number.isFinite(ratio) || ratio <= 0) {
    throw new RangeError('Board aspect ratio must be finite and positive');
  }
  return ratio;
}

type PuzzleArea = 'title' | 'header' | 'legend' | 'timeline' | 'actions';

function PuzzleFixedRegion(props: {
  children: JSX.Element;
  name: string;
  area: PuzzleArea;
}): JSX.Element {
  const slot = createScreenSlot(() => props.children);
  return (
    <Show when={slot.present()}>
      <div
        class={`${styles['fixed']} ${styles[props.area]}`}
        {...dataAttrs({ component: props.name })}
      >
        {slot.content()}
      </div>
    </Show>
  );
}

/**
 * Host-chrome puzzle play: largest fitting square, fixed controls, no second
 * bar. On a phone one column: the title and its facts, the header (feed,
 * coaching), the board, the legend, the actions, the move list; every
 * region's content keeps the page's one inset. Wide, the game screens' template:
 * the title over everything, the board on the left, and beside it one
 * panel card, as a game's record is, top to bottom: the header (feed, the
 * prompt), the actions right under the prompt, the move list, the legend.
 * A square board's panel runs to the column's end, as a game's rail does.
 */
function PuzzleTitle(props: {
  title: JSX.Element | undefined;
  facts: JSX.Element | undefined;
}): JSX.Element {
  const facts = createScreenSlot(() => props.facts);
  return (
    <PuzzleFixedRegion name="PuzzleTitle" area="title">
      <Show when={props.title}>
        <div class={styles['puzzleHeading']}>
          <ScreenIntro title={props.title} />
          <Show when={facts.present()}>
            <div class={styles['puzzleFacts']}>{facts.content()}</div>
          </Show>
        </div>
      </Show>
    </PuzzleFixedRegion>
  );
}

function PuzzleHeader(props: {
  header: JSX.Element | undefined;
  info: JSX.Element | undefined;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <PuzzleFixedRegion name="PuzzleHeader" area="header">
      {props.header}
      <Show when={props.info !== undefined}>
        <div
          class={own['info']}
          role="group"
          aria-label={t`Puzzle details`}
          tabindex={props.info === true ? undefined : 0}
          {...dataAttrs({ component: 'PuzzleInfo' })}
        >
          {props.info}
        </div>
      </Show>
    </PuzzleFixedRegion>
  );
}

export function PuzzleScreen(props: PuzzleScreenProps): JSX.Element {
  const ratio = createMemo(() =>
    requireBoardAspectRatio(props.boardAspectRatio)
  );
  let root: HTMLDivElement | undefined;
  useScreenFocus(
    () => root,
    () => props.screenId
  );
  return (
    <div class={styles['puzzleFrame']}>
      <div
        ref={root}
        class={own['workspace']}
        style={{ '--ui-puzzle-column-ratio': ratio() }}
        data-board-sizing={props.boardSizing ?? 'fit'}
        {...dataAttrs({
          component: 'PuzzleScreen',
          ...props.dataSet,
          screen: props.screenId,
        })}
      >
        <div
          class={`${styles['puzzle']} ${own['root']}`}
          data-square={String(ratio() === 1)}
          data-board-sizing={props.boardSizing ?? 'fit'}
        >
          <PuzzleTitle title={props.title} facts={props.facts} />
          <div class={styles['panelCard']} aria-hidden="true" />
          <PuzzleHeader header={props.header} info={props.info} />
          <div class={`${styles['well']} ${own['boardColumn']}`}>
            <div
              class={styles['board']}
              style={{ '--ui-play-aspect-ratio': ratio() }}
              {...dataAttrs({ component: 'PuzzleBoard' })}
            >
              {props.children}
            </div>
          </div>
          <PuzzleFixedRegion name="PuzzleLegend" area="legend">
            {props.legend}
          </PuzzleFixedRegion>
          <PuzzleFixedRegion name="PuzzleTimeline" area="timeline">
            {props.timeline}
          </PuzzleFixedRegion>
          <div class={styles['overlay']}>{props.overlay}</div>
        </div>
        <div class={own['dock']}>
          <PuzzleFixedRegion name="PuzzleActions" area="actions">
            {props.actions}
          </PuzzleFixedRegion>
        </div>
      </div>
    </div>
  );
}
