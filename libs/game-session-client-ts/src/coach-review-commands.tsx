import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { LightbulbIcon } from '@pkgs/ui-root-client-ts/icons';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { CoachReview } from './coach-review-view';

function BetterMoveButton(props: {
  readonly review: CoachReview;
  readonly ply: number;
  readonly onSeek: (ply: number) => void;
}): JSX.Element {
  const pointed = () => props.review.pointed?.ply === props.ply;
  const verdict = () => props.review.verdicts[props.ply - 1];
  return (
    <Button
      title={
        <Show when={pointed()} fallback={<Trans>Better move</Trans>}>
          <Trans>Move played</Trans>
        </Show>
      }
      icon={LightbulbIcon}
      variant="outline"
      intent="neutral"
      disabled={!pointed() && !verdict()?.better}
      onClick={() => {
        const shown = verdict();
        if (pointed()) props.onSeek(props.ply + 1);
        else if (shown !== undefined) props.review.onPoint(shown);
      }}
      dataSet={{ testid: 'coach-review-best' }}
    />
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
