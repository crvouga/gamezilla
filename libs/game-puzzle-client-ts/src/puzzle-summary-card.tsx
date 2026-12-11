import type { PuzzleCompletion } from '@libs/game-puzzle-shared-ts/completion';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { FlameIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { PuzzleRatingDelta } from './puzzle-rating-delta';

function SummaryMeta(props: { completion: PuzzleCompletion }): JSX.Element {
  return (
    <Show when={props.completion.streak > 1}>
      <StackHorizontal>
        <Badge
          intent="reward"
          icon={FlameIcon}
          label={<Trans>{props.completion.streak} streak</Trans>}
        />
      </StackHorizontal>
    </Show>
  );
}

export type PuzzleSummaryCardProps = {
  completion: PuzzleCompletion;
  displayRating: number;
  provisional: boolean;
};

/** The rating a finished puzzle made, and the streak it kept. */
export function PuzzleSummaryCard(props: PuzzleSummaryCardProps): JSX.Element {
  return (
    <StackHorizontal align="center" gap="md" shrink>
      <PuzzleRatingDelta
        ratingBefore={props.completion.ratingBefore}
        ratingAfter={props.completion.ratingAfter}
        delta={props.completion.delta}
        displayRating={props.displayRating}
        rated={props.completion.rated}
        provisional={props.provisional}
        failed={props.completion.outcome === 'failed'}
      />
      <SummaryMeta completion={props.completion} />
    </StackHorizontal>
  );
}
