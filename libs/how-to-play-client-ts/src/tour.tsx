import { GameLayout, GameScreen } from '@pkgs/game-ui-client-ts/game-screen';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { createFocusTarget } from '@pkgs/ui-root-client-ts/focus';
import { RotateCcwIcon } from '@pkgs/ui-root-client-ts/icons';
import {
  SpeakingAvatar,
  type SpeakingAvatarSpeaker,
} from '@pkgs/ui-root-client-ts/speaking-avatar';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show, untrack } from 'solid-js';
import { createClassroomProgress } from './classroom-progress';
import type { GameLesson, LessonStep } from './lesson';
import { Syllabus } from './syllabus';

function PracticeNext(props: { last: boolean; onNext: () => void }) {
  const { t } = useLingui();
  const next = createFocusTarget();
  createEffect(
    () => next.mounted(),
    (mounted) => {
      if (mounted) next.focus();
    }
  );
  return (
    <Button
      title={props.last ? t`View syllabus` : t`Next lesson`}
      focusTarget={next.target}
      onClick={props.onNext}
      dataSet={{ testid: 'practice-next' }}
    />
  );
}

function PracticeActions(props: {
  complete: boolean;
  last: boolean;
  onNext: () => void;
  onRetry: () => void;
  onLeave: () => void;
}) {
  const { t } = useLingui();
  return (
    <StackVertical gap="sm">
      <Show when={props.complete}>
        <PracticeNext last={props.last} onNext={props.onNext} />
      </Show>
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
    </StackVertical>
  );
}

function createPractice(props: Pick<PracticeProps, 'step' | 'onFinish'>) {
  const { t } = useLingui();
  const [syncKey, setSyncKey] = createSignal(0);
  const [position, setPosition] = createSignal(() => props.step.initial());
  const [status, setStatus] = createSignal<'playing' | 'refused' | 'complete'>(
    'playing'
  );
  const [guidance, setGuidance] = createSignal<string | null>(null);
  const complete = () => status() === 'complete';
  const message = () => {
    if (complete()) return props.step.success();
    const selection = guidance();
    if (selection) return selection;
    const prompt = props.step.prompt();
    return status() === 'refused' ? t`Try again. ${prompt}` : prompt;
  };
  const act = (action: string) => {
    if (complete()) return;
    setGuidance(null);
    const next = props.step.play(position(), action);
    if (next === null) {
      setSyncKey((n) => n + 1);
      setStatus('refused');
      return;
    }
    setPosition(next);
    if (props.step.reachedGoal?.(next) ?? true) {
      setStatus('complete');
      props.onFinish();
    } else {
      setStatus('playing');
    }
  };
  return { complete, message, syncKey, position, act, setGuidance };
}

type PracticeProps = {
  title: string;
  step: LessonStep;
  index: number;
  total: number;
  speaker?: SpeakingAvatarSpeaker | undefined;
  onFinish: () => void;
  onNext: () => void;
  onRetry: () => void;
  onLeave: () => void;
};

function Practice(props: PracticeProps): JSX.Element {
  const { t } = useLingui();
  const { complete, message, syncKey, position, act, setGuidance } =
    createPractice(props);
  return (
    <GameScreen
      screenId="game-lesson"
      title={props.step.title()}
      keepTitle
      compactInset="narrow"
      facts={
        <P variant="caption">
          <Trans>
            {props.title} · Lesson {props.index + 1} of {props.total}
          </Trans>
        </P>
      }
    >
      <GameLayout
        stageAlign="center"
        setup={
          <Surface kind="panel" padding="sm" gap="sm">
            <SpeakingAvatar
              message={message()}
              contextKey={`${props.step.id}-${syncKey()}`}
              speaker={props.speaker}
              header={
                <P variant="bodyBold">
                  {complete() ? t`Lesson complete` : t`Your turn`}
                </P>
              }
              dataSet={{ testid: 'practice-prompt' }}
            />
          </Surface>
        }
        controls={
          <PracticeActions
            complete={complete()}
            last={props.index + 1 === props.total}
            onRetry={props.onRetry}
            onLeave={props.onLeave}
            onNext={props.onNext}
          />
        }
      >
        <StackVertical inert={complete()}>
          <props.step.Board
            position={position()}
            syncKey={syncKey()}
            complete={complete()}
            onAction={act}
            onGuide={setGuidance}
            onLeave={props.onLeave}
          />
        </StackVertical>
      </GameLayout>
    </GameScreen>
  );
}

export function GameHowToPlayView(props: {
  title: string;
  gameId: string;
  lesson: GameLesson;
  activeId: string | undefined;
  speaker?: SpeakingAvatarSpeaker | undefined;
  onOpen: (id: string) => void;
  onSyllabus: () => void;
}): JSX.Element {
  const progress = untrack(() =>
    createClassroomProgress(props.gameId, props.lesson)
  );
  const [attempt, setAttempt] = createSignal(0);
  const practice = () => {
    const index = props.lesson.findIndex((step) => step.id === props.activeId);
    const step = props.lesson[index];
    return step && { step, index, attempt: attempt() };
  };
  return (
    <Show
      when={practice()}
      keyed
      fallback={
        <Syllabus
          title={props.title}
          lesson={props.lesson}
          completed={progress.filter((entry) => entry.complete()).length}
          isComplete={(i) => progress[i]?.complete() ?? false}
          onOpen={props.onOpen}
        />
      }
    >
      {({ step, index: i }) => (
        <Practice
          step={step}
          title={props.title}
          index={i}
          total={props.lesson.length}
          speaker={props.speaker}
          onFinish={() => progress[i]?.finish()}
          onRetry={() => setAttempt((n) => n + 1)}
          onNext={() => {
            const next = props.lesson[i + 1];
            if (next) props.onOpen(next.id);
            else props.onSyllabus();
          }}
          onLeave={props.onSyllabus}
        />
      )}
    </Show>
  );
}
