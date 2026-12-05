import {
  applyLessonChange,
  type LessonAttempt,
  type LessonChange,
  startLesson,
} from '@libs/spaces-shared-ts/classroom';
import { createSignal } from 'solid-js';
import type { LessonStep } from './lesson';

export type ClassroomProgress = {
  readonly completed: (id: string) => boolean;
  readonly finish: (id: string) => void;
  readonly saveFailed?: (() => boolean) | undefined;
};

export type Classroom = ClassroomProgress & {
  readonly board: () => LessonAttempt | null;
  readonly watching: () => boolean;
  readonly choose: (id: string | null) => void;
  readonly change: (change: LessonChange) => void;
};

export function localClassroom(
  activeId: () => string | undefined,
  open: (id: string | null) => void,
  progress?: ClassroomProgress | undefined
): Classroom {
  const [round, restart] = createSignal(0);
  const [board, setBoard] = createSignal<LessonAttempt | null>(() => {
    const id = activeId();
    const run = round();
    return id ? startLesson(id, `${id}:${run}`) : null;
  });
  const [completed, setCompleted] = createSignal<readonly string[]>([]);
  return {
    board,
    watching: () => false,
    choose: (id) => {
      if (id !== null && id === activeId()) restart((n) => n + 1);
      else open(id);
    },
    change: (change) =>
      setBoard((attempt) => attempt && applyLessonChange(attempt, change)),
    completed: progress
      ? progress.completed
      : (id) => completed().includes(id),
    finish: progress
      ? progress.finish
      : (id) => setCompleted((ids) => (ids.includes(id) ? ids : [...ids, id])),
    saveFailed: progress?.saveFailed,
  };
}

export function replayLesson(step: LessonStep, moves: readonly string[]) {
  let position = step.initial();
  let complete = false;
  for (let i = 0; i < moves.length; i++) {
    if (complete) return null;
    const action = moves[i];
    if (action === undefined) return null;
    const next = step.play(position, action, i);
    if (next === null) return null;
    position = next;
    complete = step.reachedGoal?.(next, i + 1) ?? true;
  }
  return { position, complete };
}
