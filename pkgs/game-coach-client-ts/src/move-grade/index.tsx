import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { MoveGrade } from '@pkgs/turn-game-shared-ts/game-coach';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import styles from './move-grade.module.css';

const LETTERS: Partial<Record<MoveGrade, string>> = {
  brilliant: '!!',
  great: '!',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};

const DRAWINGS: Partial<Record<MoveGrade, string>> = {
  best: 'M12 4.6l2.2 4.8 5.2.6-3.9 3.5 1.1 5.1L12 16l-4.6 2.6 1.1-5.1L4.6 10l5.2-.6z',
  excellent: 'M5.8 12.6l4.1 4.1 8.3-9',
  good: 'M5.8 12.6l4.1 4.1 8.3-9',
  book: 'M12 8.2c-1.8-1.5-4-1.9-6.4-1.8v9.8c2.4-.1 4.6.3 6.4 1.8 1.8-1.5 4-1.9 6.4-1.8V6.4c-2.4-.1-4.6.3-6.4 1.8zm0 0V18',
  forced: 'M6 12h11.4M12.8 7.2l4.8 4.8-4.8 4.8',
  miss: 'M7.2 7.2l9.6 9.6M16.8 7.2l-9.6 9.6',
};

export function useMoveGradeLabel(): (grade: MoveGrade) => string {
  const { t } = useLingui();
  return (grade) => {
    const labels: Readonly<Record<MoveGrade, string>> = {
      brilliant: t`Brilliant`,
      great: t`Great`,
      best: t`Best`,
      excellent: t`Excellent`,
      good: t`Good`,
      book: t`Book`,
      forced: t`Forced`,
      inaccuracy: t`Inaccuracy`,
      mistake: t`Mistake`,
      miss: t`Miss`,
      blunder: t`Blunder`,
    };
    return labels[grade];
  };
}

/** The round mark a reviewed move wears; its word always stands beside it. */
export function MoveGradeMark(props: {
  readonly grade: MoveGrade;
  /** `sm` sits inside a move in a list. Defaults to `md`. */
  readonly size?: 'sm' | 'md' | undefined;
}): JSX.Element {
  return (
    <svg
      class={styles['mark']}
      data-grade={props.grade}
      data-size={props.size ?? 'md'}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="12" />
      <Show
        when={DRAWINGS[props.grade]}
        fallback={
          <text x="12" y="17" text-anchor="middle">
            {LETTERS[props.grade]}
          </text>
        }
      >
        {(path) => (
          <path d={path()} data-filled={String(props.grade === 'best')} />
        )}
      </Show>
    </svg>
  );
}
