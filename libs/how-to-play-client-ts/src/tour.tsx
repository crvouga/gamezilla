import type { LessonAttempt } from '@libs/spaces-shared-ts/games';
import { GameLayout, GameScreen } from '@pkgs/game-ui-client-ts/game-screen';
import { SpectatorIndicator } from '@pkgs/game-ui-client-ts/spectator-indicator';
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
import { createEffect, createMemo, Show, untrack } from 'solid-js';
import {
  type Classroom,
  type ClassroomProgress,
  localClassroom,
  replayLesson,
} from './classroom';
import type { GameLesson, LessonStep } from './lesson';
import { Syllabus } from './syllabus';

function PracticeNext(props: { last: boolean; onNext: () => void }) {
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

type PracticeProps = {
  title: string;
  step: LessonStep;
  index: number;
  total: number;
  speaker?: SpeakingAvatarSpeaker | undefined;
  room: Classroom;
  attempt: LessonAttempt;
  onNext: () => void;
};

function usePractice(props: PracticeProps) {
  const played = createMemo(() =>
    replayLesson(props.step, props.attempt.moves)
  );
  const moveCount = () => props.attempt.moves.length;
  const complete = () => played()?.complete === true;
  const reveal = () => !props.step.challenge || props.attempt.hint;
  const authorized = () =>
    !props.room.watching() && !complete() && played() !== null;
  const act = (action: string) => {
    const before = played();
    if (!before || !authorized()) return;
    const stepIndex = moveCount();
    const next = props.step.play(before.position, action, stepIndex);
    props.room.change(
      next === null ? { kind: 'refused', action } : { kind: 'move', action }
    );
    if (
      next !== null &&
      (props.step.reachedGoal?.(next, stepIndex + 1) ?? true)
    )
      props.room.finish(props.step.id);
  };
  return { played, moveCount, complete, reveal, authorized, act };
}

function LessonControls(
  props: PracticeProps & { reveal: boolean; complete: boolean }
): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={!props.room.watching()}>
      <Show when={!props.reveal && !props.complete}>
        <Button
          title={t`Show hint`}
          variant="outline"
          size="sm"
          onClick={() => props.room.change({ kind: 'hint' })}
          dataSet={{ testid: 'practice-hint' }}
        />
      </Show>
      <Show when={props.complete && props.room.saveFailed?.(props.step.id)}>
        <Button
          title={t`Retry saving progress`}
          onClick={() => props.room.finish(props.step.id)}
          dataSet={{ testid: 'practice-retry-save' }}
        />
      </Show>
      <PracticeActions
        complete={props.complete}
        last={props.index + 1 === props.total}
        onRetry={() => props.room.choose(props.step.id)}
        onLeave={() => props.room.choose(null)}
        onNext={props.onNext}
      />
    </Show>
  );
}

function namedMistake(
  step: LessonStep,
  wrong: string | null,
  position: string,
  count: number
): string | undefined {
  if (wrong === null) return undefined;
  const specific = step.mistakePrompt?.(wrong, position, count);
  return specific ?? undefined;
}

function lessonPrompt(
  step: LessonStep,
  position: string,
  count: number,
  challenge: string | undefined
): string {
  if (count > 0 && step.nextPrompt) return step.nextPrompt(position, count);
  return challenge ?? step.nextPrompt?.(position, count) ?? step.prompt();
}

function LessonCoach(
  props: PracticeProps & { position: string | undefined; complete: boolean }
): JSX.Element {
  const { t } = useLingui();
  const message = () => {
    const pos = props.position;
    const count = props.attempt.moves.length;
    if (pos === undefined)
      return t`This lesson position could not be restored. The host can restart the lesson.`;
    if (props.complete) return props.step.success();
    const challenge = props.step.challenge?.();
    const hideHint = challenge !== undefined && !props.attempt.hint;
    const prompt = lessonPrompt(
      props.step,
      pos,
      count,
      hideHint ? challenge : undefined
    );
    if (props.attempt.focus && !hideHint && props.step.focusPrompt)
      return props.step.focusPrompt(props.attempt.focus, pos, count);
    if (!props.attempt.refused) return prompt;
    return (
      namedMistake(props.step, props.attempt.wrongAction, pos, count) ??
      t`Try again. ${prompt}`
    );
  };
  return (
    <Surface kind="panel" padding="sm" gap="sm">
      <SpeakingAvatar
        message={message()}
        contextKey={`${props.attempt.run}-${props.attempt.moves.length}-${props.attempt.retries}-${props.attempt.hint ? 1 : 0}`}
        speaker={props.speaker}
        header={
          <P variant="bodyBold">
            {props.complete
              ? t`Lesson complete`
              : props.room.watching()
                ? t`Host’s turn`
                : t`Your turn`}
          </P>
        }
        dataSet={{ testid: 'practice-prompt' }}
      />
    </Surface>
  );
}

function Practice(props: PracticeProps): JSX.Element {
  const { played, moveCount, complete, reveal, authorized, act } =
    usePractice(props);
  return (
    <GameScreen
      screenId="game-lesson"
      title={props.step.title()}
      keepTitle
      compactInset="narrow"
      facts={
        <StackHorizontal align="center" wrap gap="sm">
          <Show when={props.room.watching()}>
            <SpectatorIndicator />
          </Show>
          <P variant="caption">
            <Trans>
              {props.title} · Lesson {props.index + 1} of {props.total}
            </Trans>
          </P>
        </StackHorizontal>
      }
    >
      <GameLayout
        stageAlign="center"
        setup={
          <LessonCoach
            {...props}
            position={played()?.position}
            complete={complete()}
          />
        }
        controls={
          <LessonControls {...props} reveal={reveal()} complete={complete()} />
        }
      >
        <StackVertical inert={complete() || props.room.watching()}>
          <props.step.Board
            position={played()?.position ?? props.step.initial()}
            moveCount={moveCount()}
            syncKey={props.attempt.retries}
            complete={complete()}
            onAction={act}
            readOnly={props.room.watching()}
            showGuide={reveal() && !complete()}
            onGuide={(focus) => {
              untrack(() => {
                if (authorized() && props.attempt.focus !== focus)
                  props.room.change({ kind: 'focus', focus });
              });
            }}
            onLeave={() => {
              if (!props.room.watching()) props.room.choose(null);
            }}
          />
        </StackVertical>
      </GameLayout>
    </GameScreen>
  );
}

export function ClassroomView(props: {
  title: string;
  lesson: GameLesson;
  speaker?: SpeakingAvatarSpeaker | undefined;
  room: Classroom;
}): JSX.Element {
  const index = () =>
    props.lesson.findIndex((step) => step.id === props.room.board()?.lesson);
  const selected = (): string | undefined => {
    const active = props.room.board();
    return index() >= 0 && active
      ? `${active.lesson}:${active.run}`
      : undefined;
  };
  return (
    <Show
      when={selected()}
      keyed
      fallback={
        <Syllabus title={props.title} lesson={props.lesson} room={props.room} />
      }
    >
      {(_run) => {
        const i = untrack(index);
        const step = props.lesson[i] ?? props.lesson[0];
        const attempt = () => props.room.board();
        return (
          <Show when={attempt()}>
            {(board) => (
              <Practice
                title={props.title}
                step={step}
                index={i}
                total={props.lesson.length}
                room={props.room}
                attempt={board()}
                speaker={props.speaker}
                onNext={() =>
                  props.room.choose(props.lesson[i + 1]?.id ?? null)
                }
              />
            )}
          </Show>
        );
      }}
    </Show>
  );
}

export function GameHowToPlayView(props: {
  title: string;
  gameId: string;
  lesson: GameLesson;
  activeId: string | undefined;
  speaker?: SpeakingAvatarSpeaker | undefined;
  progress?: ClassroomProgress | undefined;
  onOpen: (id: string) => void;
  onSyllabus: () => void;
}): JSX.Element {
  const room = localClassroom(props);
  return (
    <ClassroomView
      title={props.title}
      lesson={props.lesson}
      speaker={props.speaker}
      room={room}
    />
  );
}
