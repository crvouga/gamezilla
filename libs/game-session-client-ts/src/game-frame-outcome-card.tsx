import { t } from '@lingui/core/macro';
import { CoachLine } from '@pkgs/game-coach-client-ts/coach-line';
import {
  type GameResultPlayer,
  GameResultPlayers,
} from '@pkgs/game-ui-client-ts/game-result/game-result-players';
import {
  GameResultCard,
  type GameResultCardProps,
} from '@pkgs/game-ui-client-ts/game-stage-overlay';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { reviewRead } from './coach-review-view';
import { FrameHolderAvatar, FrameHolderName } from './game-frame-people';
import { FrameResultView } from './game-frame-result-view';
import type {
  FramePeople,
  FrameResult,
  FrameStanding,
} from './game-frame-view-types';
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

function resultTip(tone: GameResultCardProps['tone']) {
  if (tone === 'won') return t`Which choice made the difference for you?`;
  if (tone === 'lost')
    return t`Pick one moment you’d play differently next time.`;
  if (tone === 'drawn') return t`Where was the best chance to break the tie?`;
  return t`What stood out to you in that game?`;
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
  const caption = [outcomeReason(props), note]
    .filter((part) => part !== '')
    .join(' ');
  return caption === '' ? undefined : caption;
}

function duelScore(standing: FrameStanding, tied: boolean): string {
  if (standing.score !== null) return standing.score;
  if (tied) return '½';
  return standing.place === 1 ? '1' : '0';
}

function duelists(
  result: FrameResult,
  people: FramePeople | undefined
): readonly [GameResultPlayer, GameResultPlayer] | null {
  const [one, two] = [...result.standings].sort(
    (a, b) => Number(b.you) - Number(a.you)
  );
  if (!one || !two || result.standings.length !== 2) return null;
  const tied = one.place === two.place;
  const player = (standing: FrameStanding): GameResultPlayer => ({
    id: standing.id,
    name: (
      <FrameHolderName
        holder={standing.holder}
        plainName={standing.name}
        people={people}
      />
    ),
    avatar: (
      <FrameHolderAvatar
        holder={standing.holder}
        plainName={standing.name}
        size="lg"
        people={people}
      />
    ),
    score: duelScore(standing, tied),
    winner: !tied && standing.place === 1,
  });
  return [player(one), player(two)];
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
      <Show
        when={props.coachReview}
        fallback={
          <Show when={props.result}>
            <CoachLine
              message={resultTip(tone())}
              hushed
              fixedHeight={false}
              numberOfLines={1}
            />
          </Show>
        }
      >
        {(review) => (
          <CoachLine
            message={review().summary.message}
            mood={review().summary.mood}
            contextKey={`${review().id}:result`}
            about="game"
            hushed={!reviewRead(review())}
          />
        )}
      </Show>
      <Show when={props.result}>
        {(result) => (
          <>
            <Show when={duelists(result(), props.people)}>
              {(players) => (
                <GameResultPlayers
                  players={players()}
                  aria-label={t`Final score`}
                />
              )}
            </Show>
            <FrameResultView result={result()} people={props.people} />
          </>
        )}
      </Show>
    </GameResultCard>
  );
}
