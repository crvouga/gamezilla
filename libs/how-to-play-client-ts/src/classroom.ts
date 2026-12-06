import {
  applyLessonChange,
  type LessonAttempt,
  type LessonChange,
  startLesson,
} from '@libs/spaces-shared-ts/classroom';
import { createMemo, createSignal } from 'solid-js';
import type { LessonStep } from './lesson';

export type ClassroomProgress = {
  readonly completed: (id: string) => boolean;
  readonly finish: (id: string) => void;
  readonly saveFailed?: ((id: string) => boolean) | undefined;
  readonly ready?: (() => boolean) | undefined;
};

export type Classroom = ClassroomProgress & {
  readonly board: () => LessonAttempt | null;
  readonly watching: () => boolean;
  readonly choose: (id: string | null) => void;
  readonly change: (change: LessonChange) => void;
};

type LocalCourse = {
  readonly activeId: string | undefined;
  readonly onOpen: (id: string) => void;
  readonly onSyllabus: () => void;
  readonly progress?: ClassroomProgress | undefined;
};

export function localClassroom(source: LocalCourse): Classroom {
  const [round, restart] = createSignal(0);
  const activeId = createMemo(() => source.activeId);
  const [board, setBoard] = createSignal<LessonAttempt | null>(() => {
    const id = activeId();
    const run = round();
    return id ? startLesson(id, `${id}:${run}`) : null;
  });
  const [completed, setCompleted] = createSignal<readonly string[]>([]);
  const saved = () => source.progress;
  return {
    board,
    watching: () => false,
    choose: (id) => {
      if (id !== null && id === activeId()) restart((n) => n + 1);
      else if (id === null) source.onSyllabus();
      else source.onOpen(id);
    },
    change: (change) =>
      setBoard((attempt) => attempt && applyLessonChange(attempt, change)),
    completed: (id) => saved()?.completed(id) ?? completed().includes(id),
    finish: (id) => {
      const progress = saved();
      if (progress) progress.finish(id);
      else setCompleted((ids) => (ids.includes(id) ? ids : [...ids, id]));
    },
    saveFailed: (id) => saved()?.saveFailed?.(id) ?? false,
    ready: () => saved()?.ready?.() ?? true,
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
