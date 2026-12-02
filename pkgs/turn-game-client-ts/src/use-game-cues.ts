import type { GameArrival } from '@pkgs/turn-game-shared-ts/game-presentation';
import { type Accessor, createEffect, createSignal, untrack } from 'solid-js';
import {
  endingArrival,
  type GameCueMoment,
  momentCues,
} from './game-cue-moments';
import { useGameCuePort } from './game-cue-port';
import { useGamePresentation } from './turn-games-context';

export function useGameCues(
  moment: Accessor<GameCueMoment>
): Accessor<GameArrival | null> {
  const port = useGameCuePort();
  const presentation = useGamePresentation();
  const [arrival, setArrival] = createSignal<GameArrival | null>(null);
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
    const ended = endingArrival(before, now);
    if (ended !== null) setArrival(ended);
  });
  return arrival;
}
