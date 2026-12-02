import { FRAME_NO_PLAY } from '@libs/game-session-client-ts/game-frame-empty';
import type { GameSessionPlace } from '@libs/game-session-client-ts/game-session-places';
import { screen } from '@solidjs/testing-library';
import { frameProps, status } from './frame-fixture';

export const shown = (id: string): boolean => screen.queryByTestId(id) !== null;

export function precedes(first: Element, second: Element): boolean {
  return Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING
  );
}

export const stage = (): Element => {
  const found = document.querySelector('[data-component="GameBoardStage"]');
  if (found === null) throw new Error('no board stage');
  return found;
};

export const over = (place: GameSessionPlace = { screen: 'result' }) =>
  frameProps({
    phase: 'completed',
    place,
    play: FRAME_NO_PLAY,
    status: status({
      description: 'Second side wins by resignation.',
      emphasis: 'neutral',
    }),
    next: { plays: true, canCreate: true, reviewable: true },
    result: {
      headline: 'You lost',
      note: 'You resigned.',
      scoreLabel: null,
      standings: [],
    },
  });
