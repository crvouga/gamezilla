import {
  GameResultDialog,
  type GameResultDialogState,
} from '@pkgs/game-ui-client-ts/game-session-layout';
import { GameResultCard } from '@pkgs/game-ui-client-ts/game-stage-overlay';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { createFocusTarget } from '@pkgs/ui-root-client-ts/focus';
import { ArrowRightIcon, RotateCcwIcon } from '@pkgs/ui-root-client-ts/icons';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { SpeakingAvatar } from '@pkgs/ui-root-client-ts/speaking-avatar';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createEffect, Show } from 'solid-js';
import type { LessonStep } from './lesson';

export function PracticeNext(props: {
  readonly last: boolean;
  readonly onNext: () => void;
}): JSX.Element {
  const { t } = useLingui();
  const next = createFocusTarget();
  createEffect(
    () => next.mounted(),
    (mounted) => {
      if (mounted) next.focus({ preventScroll: true });
    }
  );
  return (
    <Button
      title={props.last ? t`View syllabus` : t`Next lesson`}
      icon={ArrowRightIcon}
      fullWidth
      focusTarget={next.target}
      onClick={props.onNext}
      dataSet={{ testid: 'practice-next' }}
    />
  );
}

export function PracticeSecondaryActions(props: {
  readonly complete: boolean;
  readonly last: boolean;
  readonly onRetry: () => void;
  readonly onLeave: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackHorizontal align="center" gap="sm">
      <Show when={!props.complete || !props.last}>
        <Button
          title={t`Syllabus`}
          intent="neutral"
          variant="outline"
          size="sm"
          flex={1}
          dataSet={{ testid: 'practice-syllabus' }}
          onClick={props.onLeave}
        />
      </Show>
      <Button
        title={t`Restart lesson`}
        intent="neutral"
        variant="outline"
        size="sm"
        flex={1}
        icon={RotateCcwIcon}
        dataSet={{ testid: 'practice-retry' }}
        onClick={props.onRetry}
      />
    </StackHorizontal>
  );
}

function LessonCompleteAlerts(props: {
  readonly visible: boolean;
  readonly onRetrySave: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={props.visible}>
      <StackVertical gap="sm">
        <Notice tone="warning">
          <Trans>Progress could not be saved.</Trans>
        </Notice>
        <Button
          title={t`Retry saving progress`}
          onClick={props.onRetrySave}
          dataSet={{ testid: 'practice-retry-save' }}
        />
      </StackVertical>
    </Show>
  );
}

function LessonCompleteActions(props: {
  readonly open: boolean;
  readonly watching: boolean;
  readonly last: boolean;
  readonly onRetry: () => void;
  readonly onLeave: () => void;
}): JSX.Element {
  return (
    <Show when={props.open}>
      <Show
        when={!props.watching}
        fallback={
          <P variant="caption" tone="secondary">
            <Trans>Waiting for the host to choose the next lesson.</Trans>
          </P>
        }
      >
        <PracticeSecondaryActions
          complete
          last={props.last}
          onRetry={props.onRetry}
          onLeave={props.onLeave}
        />
      </Show>
    </Show>
  );
}

type LessonCompleteProps = {
  readonly state: GameResultDialogState;
  readonly title: string;
  readonly step: LessonStep;
  readonly index: number;
  readonly total: number;
  readonly courseComplete: boolean;
  readonly watching: boolean;
  readonly saveFailed: boolean;
  readonly onRetrySave: () => void;
  readonly onNext: () => void;
  readonly onRetry: () => void;
  readonly onLeave: () => void;
};

export function LessonCompleteDialog(props: LessonCompleteProps): JSX.Element {
  const { t } = useLingui();
  const last = () => props.index + 1 === props.total;
  const heading = () =>
    props.courseComplete ? t`Course complete!` : t`Lesson complete!`;
  const eyebrow = () =>
    t`${props.title} · Lesson ${props.index + 1} of ${props.total}`;
  return (
    <GameResultDialog
      state={props.state}
      label={props.courseComplete ? t`Course complete` : t`Lesson complete`}
      outcome={
        <GameResultCard
          tone="won"
          eyebrow={eyebrow()}
          title={heading()}
          live
          dataSet={{ testid: 'practice-complete-dialog' }}
        >
          <SpeakingAvatar
            message={props.step.success()}
            mood="pleased"
            hushed
          />
        </GameResultCard>
      }
      alerts={
        <LessonCompleteAlerts
          visible={props.state.open() && !props.watching && props.saveFailed}
          onRetrySave={props.onRetrySave}
        />
      }
      primaryAction={
        <Show when={props.state.open() && !props.watching}>
          <PracticeNext last={last()} onNext={props.onNext} />
        </Show>
      }
      actions={
        <LessonCompleteActions
          open={props.state.open()}
          watching={props.watching}
          last={last()}
          onRetry={props.onRetry}
          onLeave={props.onLeave}
        />
      }
    />
  );
}
