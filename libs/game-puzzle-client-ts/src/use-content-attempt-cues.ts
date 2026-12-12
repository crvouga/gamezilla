import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import type { GameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import { useCoachCue } from '@pkgs/ui-root-client-ts/coach-voice';
import { type Accessor, createEffect, untrack } from 'solid-js';

type AttemptShown = {
  readonly attemptId: string;
  readonly definition: string;
  readonly read: boolean;
  readonly state: string | undefined;
  readonly complete: boolean;
  readonly packComplete?: boolean | undefined;
};

export type PlayedAction = {
  readonly note: (action: string) => void;
  readonly take: () => string | null;
};

export function createPlayedAction(): PlayedAction {
  const held: { action: string | null } = { action: null };
  return {
    note: (action) => {
      held.action = action;
    },
    take: () => {
      const action = held.action;
      held.action = null;
      return action;
    },
  };
}

function completionCue(packComplete: boolean | undefined) {
  return packComplete === true ? 'pack-completed' : 'puzzle-solved';
}

export function useContentAttemptCues(args: {
  readonly shown: Accessor<AttemptShown>;
  readonly played: PlayedAction;
  readonly cues: GameCues | undefined;
}): void {
  const say = useCoachCue();
  const port = useGameCuePort();
  createEffect(args.shown, (now, before) => {
    if (before === undefined || !before.read || !now.read) return;
    if (before.attemptId !== now.attemptId) return;
    untrack(() => {
      if (before.state !== now.state && before.state !== undefined) {
        const action = args.played.take();
        if (
          typeof args.cues === 'function' &&
          now.state !== undefined &&
          action !== null
        )
          for (const cue of args.cues({
            before: before.state,
            after: now.state,
            action,
            mover: 'viewer',
            definition: now.definition,
          }))
            port.play(cue);
      }
      if (!before.complete && now.complete) {
        say({
          concept: 'puzzleSolved',
          packComplete: now.packComplete === true,
        });
        port.play(completionCue(now.packComplete));
      }
    });
  });
}
