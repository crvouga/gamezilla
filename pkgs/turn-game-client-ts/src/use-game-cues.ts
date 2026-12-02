import { type Accessor, createEffect, untrack } from 'solid-js';
import { type GameCueMoment, momentCues } from './game-cue-moments';
import { useGameCuePort } from './game-cue-port';
import { useGamePresentation } from './turn-games-context';

export function useGameCues(moment: Accessor<GameCueMoment>): void {
  const port = useGameCuePort();
  const presentation = useGamePresentation();
  createEffect(moment, (now, before) => {
    if (before === undefined) return;
    untrack(() => {
      for (const cue of momentCues(
        before,
        now,
        (position) => presentation(position).cues
      ))
        port.play(cue);
    });
  });
}
