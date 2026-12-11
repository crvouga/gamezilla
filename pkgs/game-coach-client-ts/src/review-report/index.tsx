import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import {
  MOVE_GRADES,
  type MoveGrade,
  type SideReview,
} from '@pkgs/turn-game-shared-ts/game-coach';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';
import { MoveGradeMark, useMoveGradeLabel } from '../move-grade/index';
import styles from './review-report.module.css';

export type ReviewReportSide = SideReview & {
  readonly name: string;
  readonly mark?: JSX.Element | undefined;
};

function shown(
  sides: readonly ReviewReportSide[],
  grades: 'key' | 'all'
): readonly MoveGrade[] {
  const always: ReadonlySet<MoveGrade> = new Set<MoveGrade>([
    'brilliant',
    'great',
    'best',
    'mistake',
    'miss',
    'blunder',
  ]);
  return MOVE_GRADES.filter((grade) =>
    grades === 'key'
      ? always.has(grade)
      : sides.some((side) => side.grades[grade] > 0)
  );
}

function ReportHead(props: {
  readonly sides: readonly ReviewReportSide[];
}): JSX.Element {
  return (
    <thead>
      <tr>
        <td />
        <For each={props.sides}>
          {(side) => (
            <th scope="col">
              <span class={styles['name']}>
                {side.mark}
                <P variant="label">{side.name}</P>
              </span>
            </th>
          )}
        </For>
      </tr>
      <tr>
        <th scope="row">
          <P variant="caption" tone="secondary">
            <Trans>Accuracy</Trans>
          </P>
        </th>
        <For each={props.sides}>
          {(side) => (
            <td>
              <P
                variant="stat"
                dataSet={{ testid: `review-accuracy-${side.side}` }}
              >
                {side.accuracy.toFixed(1)}
              </P>
            </td>
          )}
        </For>
      </tr>
    </thead>
  );
}

/**
 * How each side played a reviewed game: their accuracy, then how many of
 * their moves were brilliant, great, mistaken and so on.
 */
export function ReviewReport(props: {
  readonly sides: readonly ReviewReportSide[];
  /** `key` lists the grades worth talking about; `all`, every one played. */
  readonly grades?: 'key' | 'all' | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const label = useMoveGradeLabel();
  const rows = createMemo(() => shown(props.sides, props.grades ?? 'key'));
  return (
    <table
      class={styles['report']}
      aria-label={t`How each side played`}
      data-component="ReviewReport"
    >
      <ReportHead sides={props.sides} />
      <tbody>
        <For each={rows()}>
          {(grade) => (
            <tr>
              <th scope="row">
                <span class={styles['grade']}>
                  <MoveGradeMark grade={grade} />
                  <P variant="body">{label(grade)}</P>
                </span>
              </th>
              <For each={props.sides}>
                {(side) => (
                  <td>
                    <Show
                      when={side.grades[grade] > 0}
                      fallback={
                        <span class={styles['none']}>{side.grades[grade]}</span>
                      }
                    >
                      <span class={styles['count']} data-grade={grade}>
                        {side.grades[grade]}
                      </span>
                    </Show>
                  </td>
                )}
              </For>
            </tr>
          )}
        </For>
      </tbody>
    </table>
  );
}
