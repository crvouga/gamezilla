import { SpectatorIndicator } from '@pkgs/game-ui-client-ts/spectator-indicator';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import {
  type CoachMood,
  SpeakingAvatar,
} from '@pkgs/ui-root-client-ts/speaking-avatar';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { PuzzleClockLabel } from './puzzle-clock-label';
import type { PuzzleStageScreenViewProps } from './puzzle-play-screen-model';
import { PuzzleStatusHeader } from './puzzle-status-header';

function formatSignedDelta(delta: number): string {
  return delta > 0 ? `+${delta}` : String(delta);
}

function StatusLineTrailing(props: PuzzleStageScreenViewProps): JSX.Element {
  const change = (): number | null =>
    typeof props.ratingChange === 'number' &&
    !(puzzleShowsResult(props) && props.result.completion !== null)
      ? props.ratingChange
      : null;
  return (
    <>
      <Show when={change()} keyed>
        {(delta) => (
          <Badge
            intent="neutral"
            label={formatSignedDelta(delta)}
            dataSet={{ testid: 'chess-puzzle-feed-rating-change' }}
          />
        )}
      </Show>
      <Show when={props.ratingChange === 'unrated'}>
        <Badge
          intent="neutral"
          label={<Trans>Unrated</Trans>}
          dataSet={{ testid: 'chess-puzzle-feed-unrated-label' }}
        />
      </Show>
      <PuzzleClockLabel elapsedMs={props.elapsedMs} />
      <Show when={props.spectator}>
        <SpectatorIndicator />
      </Show>
    </>
  );
}

export function puzzleShowsResult(props: PuzzleStageScreenViewProps): boolean {
  return (
    !props.spectator &&
    (props.status === 'solved' ||
      props.status === 'revealed' ||
      props.status === 'skipped')
  );
}

export function finishedAfterFailing(
  props: PuzzleStageScreenViewProps
): boolean {
  return (
    props.status === 'solved' && props.result.completion?.outcome === 'failed'
  );
}

function statusMood(
  kind: PuzzleStageScreenViewProps['statusKind'],
  correct: boolean | undefined
): CoachMood {
  if (kind === 'solved' || correct === true) return 'pleased';
  return kind === 'failed' ? 'kind' : 'calm';
}

/**
 * The board's one status line: whose move it is or how the attempt stands,
 * the coach's words about it under that, and the clock at its end. A line
 * finished after a wrong move has the coach say why it still counts as
 * failed, in the room the bubble already keeps, so the board never moves.
 */
export function PuzzleStatusLine(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  const { t } = useLingui();
  const handles = () => props.coach.handles;
  const message = (): string =>
    finishedAfterFailing(props)
      ? t`This one counts as failed. Retry to solve it cleanly.`
      : props.coach.message;
  const mode = useLayoutMode();
  const compact = (): boolean => mode() === 'compact';
  return (
    <SpeakingAvatar
      message={message()}
      contextKey={props.coach.contextKey}
      bubbleResolving={props.coachResolving}
      speaker={props.speaker}
      mood={props.coach.mood ?? statusMood(props.statusKind, props.correct)}
      dataSet={handles() ? { testid: 'puzzle-assistant' } : undefined}
      data-observation={handles()?.observation}
      data-purpose={handles()?.purpose}
      data-puzzle={handles()?.puzzleId}
      header={
        <PuzzleStatusHeader
          kind={props.statusKind}
          solutionShown={props.status === 'revealed'}
          solverSide={props.solverSide ?? null}
          correct={props.correct}
          retryOpen={props.status === 'wrong'}
          solvedLate={finishedAfterFailing(props)}
          trailing={<StatusLineTrailing {...props} />}
        />
      }
      numberOfLines={2}
      fixedHeight={compact()}
    />
  );
}
