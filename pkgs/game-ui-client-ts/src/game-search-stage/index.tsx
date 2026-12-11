import styles from '@pkgs/game-ui-client-ts/game-search-stage/game-search-stage.module.css';
import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import { Spinner } from '@pkgs/ui-root-client-ts/spinner';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { GameTile, type GameTileMotif } from '../game-tile';

export type GameSearchStageProps = {
  motif: GameTileMotif;
  /** What the search is doing, in a word or two (`Searching…`). */
  title: JSX.Element;
  /** What is being looked for. Announced politely as it changes. */
  description: JSX.Element;
  /** The elapsed time, already worded by the caller ("12 seconds"). */
  elapsed: JSX.Element;
  /** Quiet progress detail under the elapsed time (e.g. expanding rating range). */
  detail?: JSX.Element | undefined;
  /**
   * In place of the spinner while the search cannot run (no connection):
   * a still mark, so nothing seems to be looking.
   */
  mark?: JSX.Element | undefined;
  /**
   * Under the stage: who is searching and the clock they chose, as a seat
   * strip (a `GamePlayerBar`), where the game's own seat will be.
   */
  seat?: JSX.Element | undefined;
  dataSet?: ComponentDataSet | undefined;
};

const OPPONENT_FACE = 'lg';

function SearchBoard(props: {
  readonly motif: GameSearchStageProps['motif'];
  readonly active: boolean;
}): JSX.Element {
  return (
    <div class={styles['board']} data-game-slot="search-board">
      <div class={styles['tileFrame']} data-active={String(props.active)}>
        <Show when={props.active}>
          <span class={styles['pulse']} aria-hidden="true" />
        </Show>
        <GameTile motif={props.motif} size="xl" />
      </div>
      <Show when={props.active}>
        <Spinner size="md" />
      </Show>
    </div>
  );
}

/**
 * The game to come, laid out as it will be played: the opponent's place over
 * the board, still empty, with what is being looked for and for how long;
 * the game itself where the board will be; the player's own seat under it.
 * Stop stays in the screen dock.
 *
 * @example
 * ```tsx
 * <GameSearchStage
 *   motif="discs"
 *   title="Searching…"
 *   description="Looking for a 5+3 Connect Four opponent."
 *   elapsed="12 seconds"
 *   seat={<GamePlayerBar name="River" />}
 * />
 * ```
 */
export function GameSearchStage(props: GameSearchStageProps): JSX.Element {
  const seat = createScreenSlot(() => props.seat);
  const detail = createScreenSlot(() => props.detail);
  const active = () => props.mark === undefined;
  return (
    <section
      class={styles['stage']}
      data-searching={String(active())}
      {...dataAttrs({ component: 'GameSearchStage', ...props.dataSet })}
    >
      <div class={styles['opponent']}>
        <span class={styles['opponentFace']} aria-hidden="true">
          <Show
            when={props.mark}
            fallback={<Avatar kind="emptySeat" size={OPPONENT_FACE} />}
          >
            {props.mark}
          </Show>
        </span>
        <div class={styles['words']}>
          <div class={styles['headline']}>
            <h2 class={`text textLabel ${styles['title']}`}>{props.title}</h2>
            <div
              class={`text textLabel textNumeral ${styles['elapsed']}`}
              role="timer"
              aria-live="off"
            >
              {props.elapsed}
            </div>
          </div>
          <div
            class={`text textCaption ${styles['line']}`}
            role="status"
            aria-live="polite"
          >
            {props.description}
          </div>
          <Show when={detail.present()}>
            <div class={`text textCaption ${styles['line']}`}>
              {detail.content()}
            </div>
          </Show>
        </div>
      </div>
      <SearchBoard motif={props.motif} active={active()} />
      <Show when={seat.present()}>
        <div class={styles['seat']} data-game-slot="search-seat">
          {seat.content()}
        </div>
      </Show>
    </section>
  );
}
