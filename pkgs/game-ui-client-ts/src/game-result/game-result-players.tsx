import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import styles from './game-result-players.module.css';

export type GameResultPlayer = {
  readonly id: string;
  readonly name: JSX.Element;
  /** An `Avatar` at `lg`. */
  readonly avatar: JSX.Element;
  /** Their side of the score (`1`, `½`, `12`). */
  readonly score: string;
  readonly winner: boolean;
  /** Under the name: their rating. */
  readonly detail?: JSX.Element | undefined;
};

function ResultPlayer(props: { readonly player: GameResultPlayer }) {
  return (
    <li
      class={styles['player']}
      data-winner={props.player.winner ? 'true' : undefined}
    >
      <span class={styles['avatar']} aria-hidden="true">
        {props.player.avatar}
      </span>
      <span class={`text textLabel ${styles['name']}`}>
        {props.player.name}
      </span>
      <Show when={props.player.detail}>{props.player.detail}</Show>
    </li>
  );
}

/**
 * `GameResultPlayers` -- the two sides of a finished game, face to face:
 * each one's picture and name, the winner's ringed in gold, with the score
 * between them. Three players or more take `GameStandings`.
 *
 * @example
 * ```tsx
 * <GameResultPlayers aria-label="Players" players={[
 *   { id: 'a', name: 'Avery', avatar: <Avatar size="lg" />, score: '1', winner: true },
 *   { id: 'b', name: 'Bob', avatar: <Avatar size="lg" />, score: '0', winner: false },
 * ]} />
 * ```
 */
export function GameResultPlayers(props: {
  readonly players: readonly [GameResultPlayer, GameResultPlayer];
  readonly 'aria-label': string;
  readonly dataSet?: ComponentDataSet | undefined;
}): JSX.Element {
  return (
    <ul
      class={styles['players']}
      aria-label={props['aria-label']}
      {...dataAttrs({ component: 'GameResultPlayers', ...props.dataSet })}
    >
      <ResultPlayer player={props.players[0]} />
      <li class={`text textTitle textNumeral ${styles['score']}`}>
        {`${props.players[0].score} – ${props.players[1].score}`}
      </li>
      <ResultPlayer player={props.players[1]} />
    </ul>
  );
}
