import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { EmbeddedScreen } from '@pkgs/ui-root-client-ts/embedded-screen';
import { createFocusTarget } from '@pkgs/ui-root-client-ts/focus';
import { OverflowMenuButton } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { ProgressBar } from '@pkgs/ui-root-client-ts/progress-bar';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show } from 'solid-js';
import type { GameLesson, LessonStep } from './lesson';

type PracticeStatus = 'playing' | 'refused' | 'complete';

function PracticeHeader(props: {
  step: LessonStep;
  index: number;
  total: number;
  onRetry: () => void;
  onLeave: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackHorizontal justify="between" align="center">
      <StackVertical gap="xs">
        <P variant="caption">
          <Trans>
            Step {props.index + 1} of {props.total}
          </Trans>
        </P>
        <P variant="bodyBold">{props.step.title()}</P>
      </StackVertical>
      <OverflowMenuButton
        aria-label={t`Lesson options`}
        dataSet={{ testid: 'practice-options' }}
        actions={[
          {
            id: 'retry',
            label: t`Retry step`,
            onClick: props.onRetry,
            dataSet: { testid: 'practice-retry' },
          },
          {
            id: 'leave',
            label: t`Leave lesson`,
            onClick: props.onLeave,
            dataSet: { testid: 'practice-leave' },
          },
        ]}
      />
    </StackHorizontal>
  );
}

function PracticeFeedback(props: {
  step: LessonStep;
  index: number;
  total: number;
  status: PracticeStatus;
}): JSX.Element {
  const { t } = useLingui();
  const complete = () => props.status === 'complete';
  return (
    <>
      <ProgressBar
        size="sm"
        accessibleLabel={t`Lesson progress`}
        progress={(props.index + Number(complete())) / props.total}
        tone={complete() ? 'success' : 'tint'}
      />
      <P role="status" dataSet={{ testid: 'practice-prompt' }}>
        {complete() ? props.step.success() : props.step.prompt()}
      </P>
      <Show when={props.status === 'refused'}>
        <P role="status">
          <Trans>Try the move described above.</Trans>
        </P>
      </Show>
    </>
  );
}

function PracticeNext(props: {
  last: boolean;
  onNext: () => void;
}): JSX.Element {
  const { t } = useLingui();
  const nextControl = createFocusTarget();
  createEffect(
    () => nextControl.mounted(),
    (ready) => {
      if (ready) nextControl.focus();
    }
  );
  return (
    <Button
      title={props.last ? t`Replay lesson` : t`Next step`}
      onClick={props.onNext}
      focusTarget={nextControl.target}
      dataSet={{ testid: 'practice-next' }}
    />
  );
}

function Practice(props: {
  step: LessonStep;
  index: number;
  total: number;
  onNext: () => void;
  onRetry: () => void;
  onLeave: () => void;
}): JSX.Element {
  const [syncKey, setSyncKey] = createSignal(0);
  const [position, setPosition] = createSignal(() => props.step.initial());
  const [status, setStatus] = createSignal<PracticeStatus>('playing');
  const complete = () => status() === 'complete';
  const last = () => props.index + 1 === props.total;
  const act = (action: string) => {
    if (complete()) return;
    const next = props.step.play(position(), action);
    if (next === null) {
      setSyncKey((n) => n + 1);
      setStatus('refused');
      return;
    }
    setPosition(next);
    setStatus(
      (props.step.reachedGoal?.(next) ?? true) ? 'complete' : 'playing'
    );
  };
  return (
    <StackVertical gap="sm">
      <Surface kind="panel" padding="md" gap="xs">
        <PracticeHeader
          step={props.step}
          index={props.index}
          total={props.total}
          onRetry={props.onRetry}
          onLeave={props.onLeave}
        />
        <PracticeFeedback
          step={props.step}
          index={props.index}
          total={props.total}
          status={status()}
        />
        <Show when={complete()}>
          <PracticeNext last={last()} onNext={props.onNext} />
        </Show>
      </Surface>
      <StackVertical inert={complete()}>
        <props.step.Board
          position={position()}
          syncKey={syncKey()}
          complete={complete()}
          onAction={act}
          onLeave={props.onLeave}
        />
      </StackVertical>
    </StackVertical>
  );
}

export function GameHowToPlayView(props: {
  title: string;
  lesson: GameLesson;
  onLeave: () => void;
}): JSX.Element {
  const [attempt, setAttempt] = createSignal({ index: 0 });
  return (
    <EmbeddedScreen
      screenId="game-how-to-play"
      width="prose"
      compactInset="narrowest"
      title={<Trans>How to play {props.title}</Trans>}
      dataSet={{ testid: 'game-how-to-play' }}
    >
      <Show when={attempt()} keyed>
        {({ index }) => (
          <Practice
            step={props.lesson[index] ?? props.lesson[0]}
            index={index}
            total={props.lesson.length}
            onRetry={() => setAttempt({ index })}
            onNext={() =>
              setAttempt({ index: (index + 1) % props.lesson.length })
            }
            onLeave={props.onLeave}
          />
        )}
      </Show>
    </EmbeddedScreen>
  );
}
