import { formatPuzzleRating } from '@libs/game-puzzle-shared-ts/rating';
import type { PuzzleStats } from '@libs/game-puzzle-shared-ts/stats';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { Sparkline } from '@pkgs/ui-root-client-ts/sparkline';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { ColorTone } from '@pkgs/ui-root-client-ts/types';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';

function signed(change: number): string {
  return change > 0 ? `+${change}` : String(change);
}

function changeTone(change: number): ColorTone {
  if (change === 0) return 'secondary';
  return change > 0 ? 'success' : 'destructive';
}

function Extremes(props: { readonly series: readonly number[] }): JSX.Element {
  return (
    <StackHorizontal justify="between">
      <P variant="caption" numeral>
        <Trans>Lowest {Math.min(...props.series)}</Trans>
      </P>
      <P variant="caption" numeral>
        <Trans>Highest {Math.max(...props.series)}</Trans>
      </P>
    </StackHorizontal>
  );
}

export type PuzzleRatingCardProps = {
  readonly stats: PuzzleStats;
  /** The summary names the figure for tests; the trend repeats it. */
  readonly ratingTestId?: string | undefined;
  readonly chartTestId?: string | undefined;
};

/**
 * The puzzle rating on one card: the number, how far it has moved over the
 * drawn series, and the series as a chart with its lowest and highest said
 * in numbers. With nothing rated yet it is the number alone.
 */
export function PuzzleRatingCard(props: PuzzleRatingCardProps): JSX.Element {
  const series = () => props.stats.ratingSeries;
  const drawn = createMemo(() => (series().length > 1 ? series() : undefined));
  const change = (): number => (series().at(-1) ?? 0) - (series()[0] ?? 0);
  return (
    <Surface kind="panel" padding="lg" gap="md" self="stretch">
      <StackHorizontal align="end" justify="between" gap="md">
        <StackVertical gap="xs">
          <P variant="caption">
            <Trans>Puzzle rating</Trans>
          </P>
          <H2 size="title" numeral testId={props.ratingTestId}>
            {formatPuzzleRating({
              rating: props.stats.currentRating,
              provisional: props.stats.provisional,
            })}
          </H2>
        </StackVertical>
        <Show when={drawn()}>
          <P variant="bodyBold" numeral tone={changeTone(change())}>
            {signed(change())}
          </P>
        </Show>
      </StackHorizontal>
      <Show when={drawn()}>
        {(values) => (
          <>
            <Sparkline
              values={values()}
              size="lg"
              filled
              testId={props.chartTestId}
            />
            <Extremes series={values()} />
          </>
        )}
      </Show>
    </Surface>
  );
}
