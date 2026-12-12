import { formatPuzzleRating } from '@libs/game-puzzle-shared-ts/rating';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { H3 } from '@pkgs/ui-root-client-ts/heading';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { ColorTone } from '@pkgs/ui-root-client-ts/types';
import type { JSX } from '@solidjs/web';

function formatSignedDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

export type PuzzleRatingDeltaProps = {
  ratingBefore: number;
  ratingAfter: number;
  delta: number;
  displayRating: number;
  /** False for a repeat attempt / exhausted-pool re-serve (§8, §9). */
  rated: boolean;
  /** §8 provisional marker on the headline rating. */
  provisional: boolean;
  /** The attempt's outcome is failed, however its line ended. */
  failed: boolean;
};

function deltaTone(props: PuzzleRatingDeltaProps): ColorTone {
  if (!props.rated || props.delta === 0) return 'secondary';
  if (props.delta < 0) return 'destructive';
  return props.failed ? 'secondary' : 'success';
}

export function PuzzleRatingDelta(props: PuzzleRatingDeltaProps): JSX.Element {
  return (
    <StackHorizontal align="baseline" gap="sm" shrink>
      <StackHorizontal>
        <P variant="caption" tone="secondary">
          <Trans>Your rating</Trans>
        </P>
      </StackHorizontal>
      <StackHorizontal>
        <H3 size="label" numeral testId="chess-puzzle-summary-rating">
          {formatPuzzleRating({
            rating: props.displayRating,
            provisional: props.provisional,
          })}
        </H3>
      </StackHorizontal>
      <StackHorizontal shrink={!props.rated}>
        <P
          variant="bodyBold"
          lines={1}
          numeral
          tone={deltaTone(props)}
          testId="chess-puzzle-summary-delta"
        >
          {props.rated ? (
            formatSignedDelta(props.delta)
          ) : (
            <Trans>Unrated · already played</Trans>
          )}
        </P>
      </StackHorizontal>
    </StackHorizontal>
  );
}
