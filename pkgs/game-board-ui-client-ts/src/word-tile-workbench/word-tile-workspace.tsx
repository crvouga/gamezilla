import {
  observeElementResize,
  settleBeforePaint,
} from '@pkgs/ui-root-client-ts/observe-element-resize';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  children,
  createSignal,
  onSettled,
  Show,
} from 'solid-js';
import styles from './word-tile-workbench.module.css';

const WIDE_REM = 38;

function heldRoom(element: HTMLElement): number | undefined {
  const region = element.closest<HTMLElement>('[data-game-board]');
  const view = element.ownerDocument.defaultView;
  if (!region || !view) return undefined;
  const scrolls = view.getComputedStyle(region).overflowY;
  return scrolls === 'auto' || scrolls === 'scroll'
    ? region.clientHeight
    : undefined;
}

function createWorkspaceMeasure(root: () => HTMLElement | undefined): {
  wide: Accessor<boolean>;
  room: Accessor<number | undefined>;
} {
  const [wide, setWide] = createSignal(false);
  const [room, setRoom] = createSignal<number>();
  onSettled(() => {
    const element = root();
    if (!element) return undefined;
    const rem =
      Number.parseFloat(
        getComputedStyle(element.ownerDocument.documentElement).fontSize
      ) || 16;
    const read = (): number | undefined => {
      const held = heldRoom(element);
      setWide(element.getBoundingClientRect().width >= WIDE_REM * rem);
      setRoom(held);
      return held;
    };
    read();
    const view = element.ownerDocument.defaultView;
    const cancelSettle = view ? settleBeforePaint(view, read) : undefined;
    const region = element.closest('[data-game-board]');
    const stops = [element, ...(region ? [region] : [])].map((target) =>
      observeElementResize(target, () => {
        read();
      })
    );
    return () => {
      cancelSettle?.();
      for (const stop of stops) stop();
    };
  });
  return { wide, room };
}

/**
 * One seat's word workspace, in reading order for its layout: the notice,
 * the board, then under it the feedback, the rack and the actions (when
 * wide, the rack beside the actions, right above the player's own seat).
 * The board comes first so it stands at the same place for a player and a
 * watcher, and the game's actions sit under it. Source order always follows
 * what is on screen, so Tab and screen readers move the way the eye does.
 * In a board box its host holds still, the workspace fills the box and
 * sizes its board to the room the rack, actions and feedback leave
 * (`data-fill`), so all of them show without scrolling; on a phone that
 * room is reserved whatever the seat holds, so a watcher's board is the
 * player's size.
 */
export function WordTileWorkspace(props: {
  notice?: JSX.Element;
  rack: JSX.Element;
  actions?: JSX.Element;
  feedback?: JSX.Element;
  board: JSX.Element;
  /** A finished game: the board is for review, so it takes less room. */
  finished?: boolean;
}): JSX.Element {
  let root: HTMLDivElement | undefined;
  const { wide, room } = createWorkspaceMeasure(() => root);
  const notice = children(() => (
    <div class={styles['notice']}>{props.notice}</div>
  ));
  const rack = children(() => <div class={styles['rack']}>{props.rack}</div>);
  const actions = children(() => (
    <div class={styles['actions']}>{props.actions}</div>
  ));
  const feedback = children(() => (
    <div class={styles['feedback']}>{props.feedback}</div>
  ));
  const board = children(() => (
    <div class={styles['board']}>{props.board}</div>
  ));
  return (
    <div
      ref={root}
      class={styles['layout']}
      data-word-tile-workspace
      data-layout={wide() ? 'wide' : 'stacked'}
      data-finished={String(props.finished === true)}
      data-fill={room() === undefined ? undefined : 'true'}
      style={{
        '--word-tile-room': room() === undefined ? undefined : `${room()}px`,
      }}
      {...dataAttrs({ component: 'WordTileWorkspace' })}
    >
      <Show
        when={wide()}
        fallback={
          <>
            {notice()}
            {board()}
            <div class={styles['tray']}>
              {feedback()}
              {rack()}
              {actions()}
            </div>
          </>
        }
      >
        {notice()}
        {board()}
        {feedback()}
        {rack()}
        {actions()}
      </Show>
    </div>
  );
}
