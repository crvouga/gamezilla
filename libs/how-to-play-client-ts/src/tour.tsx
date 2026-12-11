import type { LessonAttempt } from '@libs/spaces-shared-ts/games';
import { GameLayout, GameScreen } from '@pkgs/game-ui-client-ts/game-screen';
import {
  createGameResultDialog,
  type GameResultDialogState,
  ShowResultButton,
} from '@pkgs/game-ui-client-ts/game-session-layout';
import { SpectatorIndicator } from '@pkgs/game-ui-client-ts/spectator-indicator';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { GameCue, GameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  type CoachMood,
  SpeakingAvatar,
  type SpeakingAvatarSpeaker,
} from '@pkgs/ui-root-client-ts/speaking-avatar';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useSurfaceStackOptional } from '@pkgs/ui-root-client-ts/surface-stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { createMemo, Show, untrack } from 'solid-js';
import {
  type Classroom,
  type ClassroomProgress,
  localClassroom,
  replayLesson,
} from './classroom';
import type { GameLesson, LessonStep } from './lesson';
import {
  LessonCompleteDialog,
  PracticeNext,
  PracticeSecondaryActions,
} from './lesson-complete-dialog';
import { useLessonCues } from './lesson-cues';
import { LessonExplanation } from './lesson-explanation';
import { Syllabus } from './syllabus';

function PracticeActions(props: {
  complete: boolean;
  last: boolean;
  onNext: () => void;
  onRetry: () => void;
  onLeave: () => void;
}) {
  return (
    <StackVertical gap="sm">
      <Show when={props.complete}>
        <PracticeNext last={props.last} onNext={props.onNext} />
      </Show>
      <PracticeSecondaryActions
        complete={props.complete}
        last={props.last}
        onRetry={props.onRetry}
        onLeave={props.onLeave}
      />
    </StackVertical>
  );
}

type PracticeProps = {
  title: string;
  lesson: GameLesson;
  step: LessonStep;
  index: number;
  total: number;
  speaker?: SpeakingAvatarSpeaker | undefined;
  cues?: GameCues | undefined;
  onCue?: ((cue: GameCue) => void) | undefined;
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
  const courseComplete = () =>
    complete() &&
    !props.room.watching() &&
    props.lesson.every(
      (entry) => entry.id === props.step.id || props.room.completed(entry.id)
    );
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
  return {
    played,
    moveCount,
    complete,
    courseComplete,
    reveal,
    authorized,
    act,
  };
}

function LessonControls(
  props: PracticeProps & {
    reveal: boolean;
    complete: boolean;
    modalOpen: boolean;
    canShowModal: boolean;
    dialog: GameResultDialogState;
  }
): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={!props.modalOpen}>
      <Show when={props.complete && props.canShowModal}>
        <ShowResultButton state={props.dialog} />
      </Show>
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
  props: PracticeProps & {
    position: string | undefined;
    complete: boolean;
    courseComplete: boolean;
  }
): JSX.Element {
  const { t } = useLingui();
  const layout = useLayoutMode();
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
  const mood = (): CoachMood => {
    if (props.courseComplete) return 'delighted';
    if (props.complete) return 'pleased';
    if (props.attempt.refused) return 'kind';
    return props.step.challenge && !props.attempt.hint ? 'curious' : 'calm';
  };
  return (
    <SpeakingAvatar
      numberOfLines={4}
      fixedHeight={layout() === 'compact'}
      message={message()}
      contextKey={`${props.attempt.run}-${props.attempt.moves.length}-${props.attempt.retries}-${props.attempt.hint ? 1 : 0}`}
      speaker={props.speaker}
      mood={mood()}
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
  );
}

function PracticeFacts(props: {
  readonly title: string;
  readonly index: number;
  readonly total: number;
  readonly watching: boolean;
}): JSX.Element {
  return (
    <StackHorizontal align="center" wrap gap="sm">
      <Show when={props.watching}>
        <SpectatorIndicator />
      </Show>
      <P variant="caption">
        <Trans>
          {props.title} · Lesson {props.index + 1} of {props.total}
        </Trans>
      </P>
    </StackHorizontal>
  );
}

function PracticeBoardSlot(
  props: PracticeProps & {
    readonly position: string;
    readonly moveCount: number;
    readonly complete: boolean;
    readonly reveal: boolean;
    readonly authorized: boolean;
    readonly onAction: (action: string) => void;
  }
): JSX.Element {
  return (
    <StackVertical inert={props.complete || props.room.watching()}>
      <props.step.Board
        position={props.position}
        lastAction={props.attempt.moves.at(-1) ?? null}
        moveCount={props.moveCount}
        syncKey={props.attempt.retries}
        complete={props.complete}
        onAction={props.onAction}
        readOnly={props.room.watching()}
        showGuide={props.reveal && !props.complete}
        onGuide={(focus) => {
          untrack(() => {
            if (props.authorized && props.attempt.focus !== focus)
              props.room.change({ kind: 'focus', focus });
          });
        }}
        onLeave={() => {
          if (!props.room.watching()) props.room.choose(null);
        }}
      />
    </StackVertical>
  );
}

function usePracticeAudio(
  props: PracticeProps,
  state: ReturnType<typeof usePractice>
): void {
  const snapshot = createMemo(() => ({
    run: props.attempt.run,
    position: state.played()?.position,
    definition: props.step.definition,
    moveCount: state.moveCount(),
    lastAction: props.attempt.moves.at(-1) ?? null,
    retries: props.attempt.retries,
    hint: props.attempt.hint,
    complete: state.complete(),
    courseComplete: state.courseComplete(),
    watching: props.room.watching(),
  }));
  useLessonCues({
    snapshot,
    cues: () => props.cues,
    onCue: () => props.onCue,
  });
}

function PracticeCompletionModal(
  props: PracticeProps & {
    readonly visible: boolean;
    readonly courseComplete: boolean;
    readonly dialog: GameResultDialogState;
  }
): JSX.Element {
  return (
    <Show when={props.visible}>
      <LessonCompleteDialog
        state={props.dialog}
        title={props.title}
        step={props.step}
        index={props.index}
        total={props.total}
        courseComplete={props.courseComplete}
        watching={props.room.watching()}
        saveFailed={props.room.saveFailed?.(props.step.id) === true}
        onRetrySave={() => props.room.finish(props.step.id)}
        onNext={props.onNext}
        onRetry={() => props.room.choose(props.step.id)}
        onLeave={() => props.room.choose(null)}
      />
    </Show>
  );
}

function PracticeBody(props: {
  readonly practice: PracticeProps;
  readonly state: ReturnType<typeof usePractice>;
  readonly hasSurfaceStack: boolean;
  readonly dialog: GameResultDialogState;
}): JSX.Element {
  return (
    <GameLayout
      panel
      stageAlign="center"
      setup={
        <LessonCoach
          {...props.practice}
          position={props.state.played()?.position}
          complete={props.state.complete()}
          courseComplete={props.state.courseComplete()}
        />
      }
      controls={
        <LessonControls
          {...props.practice}
          reveal={props.state.reveal()}
          complete={props.state.complete()}
          modalOpen={props.dialog.open()}
          canShowModal={props.hasSurfaceStack}
          dialog={props.dialog}
        />
      }
      aside={
        <LessonExplanation
          step={props.practice.step}
          complete={props.state.complete()}
        />
      }
    >
      <PracticeBoardSlot
        {...props.practice}
        position={
          props.state.played()?.position ?? props.practice.step.initial()
        }
        moveCount={props.state.moveCount()}
        complete={props.state.complete()}
        reveal={props.state.reveal()}
        authorized={props.state.authorized()}
        onAction={props.state.act}
      />
    </GameLayout>
  );
}

function Practice(props: PracticeProps): JSX.Element {
  const state = usePractice(props);
  const hasSurfaceStack = useSurfaceStackOptional() !== null;
  const dialog = createGameResultDialog(
    () => hasSurfaceStack && state.complete()
  );
  usePracticeAudio(props, state);
  return (
    <GameScreen
      screenId="game-lesson"
      title={props.step.title()}
      keepTitle
      compactInset="narrow"
      facts={
        <PracticeFacts
          title={props.title}
          index={props.index}
          total={props.total}
          watching={props.room.watching()}
        />
      }
    >
      <PracticeBody
        practice={props}
        state={state}
        hasSurfaceStack={hasSurfaceStack}
        dialog={dialog}
      />
      <PracticeCompletionModal
        {...props}
        visible={hasSurfaceStack && state.complete()}
        courseComplete={state.courseComplete()}
        dialog={dialog}
      />
    </GameScreen>
  );
}

export function ClassroomView(props: {
  title: string;
  lesson: GameLesson;
  speaker?: SpeakingAvatarSpeaker | undefined;
  cues?: GameCues | undefined;
  onCue?: ((cue: GameCue) => void) | undefined;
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
                lesson={props.lesson}
                step={step}
                index={i}
                total={props.lesson.length}
                room={props.room}
                attempt={board()}
                speaker={props.speaker}
                cues={props.cues}
                onCue={props.onCue}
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
  cues?: GameCues | undefined;
  onCue?: ((cue: GameCue) => void) | undefined;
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
      cues={props.cues}
      onCue={props.onCue}
      room={room}
    />
  );
}
