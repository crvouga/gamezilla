import { t } from '@lingui/core/macro';
import { CoachLine } from '@pkgs/game-coach-client-ts/coach-line';
import {
  GameResultCard,
  type GameResultCardProps,
} from '@pkgs/game-ui-client-ts/game-stage-overlay';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { reviewRead } from './coach-review-view';
import { FrameResultView } from './game-frame-result-view';
import type { FrameResult } from './game-frame-view-types';
import type { FramePlaceProps } from './game-session-screen-view';

type Props = FramePlaceProps;

function frameResultTone(
  result: FrameResult | null
): GameResultCardProps['tone'] {
  const standings = result?.standings ?? [];
  const own = standings.find((standing) => standing.you);
  if (own === undefined) return 'neutral';
  const first = standings.filter((standing) => standing.place === 1);
  if (standings.length > 1 && first.length === standings.length) return 'drawn';
  return own.place === 1 ? 'won' : 'lost';
}

function drawn(result: Props['result']): boolean {
  const standings = result?.standings ?? [];
  return (
    standings.length > 1 && standings.every((standing) => standing.place === 1)
  );
}

function eyebrow(props: Props): string | undefined {
  if (props.phase === 'cancelled') return t`Cancelled`;
  if (props.result === null) return undefined;
  const tone = frameResultTone(props.result);
  if (tone === 'won') return t`Victory`;
  if (tone === 'lost') return t`Defeat`;
  if (drawn(props.result)) return t`Draw`;
  return t`Final result`;
}

function scoreLine(result: Props['result']): string {
  const rows = result?.standings ?? [];
  const [first, second] = rows;
  if (rows.length !== 2 || !first || !second) return '';
  if (first.score === null || second.score === null) return '';
  const name = (row: typeof first): string => (row.you ? t`You` : row.name);
  return t`${name(first)} ${first.score}, ${name(second)} ${second.score}.`;
}

function outcomeReason(props: Props): string {
  if (props.phase === 'cancelled')
    return t`Nobody won; the game was stopped before it finished.`;
  if (props.result === null) return '';
  const description = props.status?.description ?? '';
  if (!drawn(props.result)) return description;
  if (props.result.reason) return props.result.reason;
  return /^game drawn\.?$/i.test(description.trim()) ? '' : description;
}

function outcomeCaption(props: Props): string | undefined {
  const note = props.result?.note ?? '';
  const caption = [outcomeReason(props), scoreLine(props.result), note]
    .filter((part) => part !== '')
    .join(' ');
  return caption === '' ? undefined : caption;
}

/**
 * How the game ended, beside the final board (under it on a phone, heading
 * the rail beside a wide one), never over it: the whole final position
 * stays in view. A phone folds the standings behind their own control.
 */
export function FrameOutcomeCard(props: Props): JSX.Element {
  const tone = () => frameResultTone(props.result);
  const title = (): string =>
    props.result?.headline ??
    (props.phase === 'cancelled'
      ? t`The game was cancelled`
      : (props.status?.description ?? t`Game finished`));
  return (
    <GameResultCard
      tone={tone()}
      eyebrow={eyebrow(props)}
      title={title()}
      caption={outcomeCaption(props)}
      titleDataSet={{ testid: 'game-session-result-headline' }}
      dataSet={{ testid: 'game-session-outcome' }}
    >
      <Show when={props.coachReview}>
        {(review) => (
          <CoachLine
            message={review().summary.message}
            mood={review().summary.mood}
            contextKey={`${review().id}:result`}
            hushed={!reviewRead(review())}
          />
        )}
      </Show>
      <Show when={props.result}>
        {(result) => (
          <FrameResultView result={result()} people={props.people} />
        )}
      </Show>
    </GameResultCard>
  );
}
