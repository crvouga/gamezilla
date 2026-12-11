import { t } from '@lingui/core/macro';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import { LightbulbIcon } from '@pkgs/ui-root-client-ts/icons';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { CoachReview } from './coach-review-view';

const SIZE = 'lg';
const PLATE = 'surfaceMuted';

function BetterMoveButton(props: {
  readonly review: CoachReview;
  readonly ply: number;
  readonly onSeek: (ply: number) => void;
}): JSX.Element {
  const pointed = () => props.review.pointed?.ply === props.ply;
  const verdict = () => props.review.verdicts[props.ply - 1];
  return (
    <Show
      when={!pointed()}
      fallback={
        <IconButton
          label={t`Back to the move played`}
          size={SIZE}
          background={PLATE}
          onClick={() => props.onSeek(props.ply + 1)}
          dataSet={{ testid: 'coach-review-best' }}
        >
          <LightbulbIcon />
        </IconButton>
      }
    >
      <IconButton
        label={t`Show the better move`}
        size={SIZE}
        background={PLATE}
        disabled={!verdict()?.better}
        onClick={() => {
          const shown = verdict();
          if (shown !== undefined) props.review.onPoint(shown);
        }}
        dataSet={{ testid: 'coach-review-best' }}
      >
        <LightbulbIcon />
      </IconButton>
    </Show>
  );
}

/** Beside a replay's steps: the better move for the one on the board. */
export function CoachReviewCommands(props: {
  readonly review: CoachReview | null | undefined;
  readonly ply: number;
  readonly onSeek: (ply: number) => void;
}): JSX.Element {
  return (
    <Show when={props.review}>
      {(review) => (
        <BetterMoveButton
          review={review()}
          ply={props.ply}
          onSeek={props.onSeek}
        />
      )}
    </Show>
  );
}
