import type { GameCue, GameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import { useCoachCue } from '@pkgs/ui-root-client-ts/coach-voice';
import { type Accessor, createEffect, untrack } from 'solid-js';

export type LessonCueSnapshot = {
  readonly run: string;
  readonly position: string | undefined;
  readonly definition: string | undefined;
  readonly moveCount: number;
  readonly lastAction: string | null;
  readonly retries: number;
  readonly hint: boolean;
  readonly complete: boolean;
  readonly courseComplete: boolean;
  readonly watching: boolean;
};

function moveCues(
  before: LessonCueSnapshot,
  now: LessonCueSnapshot,
  cues: GameCues | undefined
): readonly GameCue[] {
  if (now.moveCount <= before.moveCount) return [];
  if (before.position === undefined || now.position === undefined) return [];
  if (typeof cues !== 'function') return [];
  const emitted = cues({
    before: before.position,
    after: now.position,
    action: now.lastAction,
    mover: now.watching ? 'watcher' : 'viewer',
    definition: now.definition,
  });
  if (emitted.length > 0) return emitted;
  return now.complete ? [] : ['puzzle-correct'];
}

function transitionCues(
  before: LessonCueSnapshot,
  now: LessonCueSnapshot,
  cues: GameCues | undefined
): readonly GameCue[] {
  if (before.run !== now.run) return [];
  const emitted: GameCue[] = [...moveCues(before, now, cues)];
  if (now.retries > before.retries) emitted.push('puzzle-wrong');
  if (!before.hint && now.hint) emitted.push('puzzle-hint');
  if (!before.complete && now.complete)
    emitted.push(now.courseComplete ? 'pack-completed' : 'puzzle-solved');
  return emitted;
}

function lessonQuery(before: LessonCueSnapshot, now: LessonCueSnapshot) {
  if (before.watching || now.watching || now.run !== before.run) return null;
  if (now.moveCount > before.moveCount && !before.complete && now.complete) {
    return {
      concept: 'lessonCompleted',
      courseComplete: now.courseComplete,
      usedHint: before.hint,
      retried: before.retries > 0,
    } as const;
  }
  if (before.retries === 0 && now.retries === 1)
    return { concept: 'lessonAttempt', firstMiss: true } as const;
  return null;
}

export function useLessonCues(args: {
  readonly snapshot: Accessor<LessonCueSnapshot>;
  readonly cues: Accessor<GameCues | undefined>;
  readonly onCue: Accessor<((cue: GameCue) => void) | undefined>;
}): void {
  const say = useCoachCue(() => args.snapshot().run);
  createEffect(args.snapshot, (now, before) => {
    if (before === undefined) return;
    untrack(() => {
      const query = lessonQuery(before, now);
      if (query) say(query);
      const play = args.onCue();
      if (play === undefined) return;
      for (const cue of transitionCues(before, now, args.cues())) play(cue);
    });
  });
}
