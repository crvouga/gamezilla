import {
  type GameSession,
  newGameSession,
  type PlayMode,
} from '@libs/game-session-shared-ts/game-session-state';
import { GameChoicesName } from '@libs/spaces-client-ts/spaces-nav-context';
import type { JSX } from '@solidjs/web';
import { untrack } from 'solid-js';
import { PEOPLE } from './game-frame-story.example';
import { useOtherGame } from './game-session-other-game';

export type OtherGameSituation =
  | { readonly kind: 'setting-up' | 'under-way' }
  | { readonly kind: 'elsewhere'; readonly mode: PlayMode };

function storySession(situation: OtherGameSituation): GameSession {
  const session = newGameSession({
    id: 'story-other-game',
    creator: PEOPLE.jordan,
    position: '',
    mode: situation.kind === 'elsewhere' ? situation.mode : 'vs-human',
  });
  return situation.kind === 'under-way'
    ? { ...session, status: 'active' }
    : session;
}

function OtherGameNotices(props: {
  readonly situation: OtherGameSituation;
  readonly shown: string;
}): JSX.Element {
  const situation = untrack(() => props.situation);
  const session = storySession(situation);
  const elsewhere = situation.kind === 'elsewhere';
  const other = useOtherGame(
    {
      current: () => (elsewhere ? null : session),
      otherGame: () => !elsewhere,
      elsewhere: () => (elsewhere ? session : null),
    },
    () => props.shown
  );
  return <>{other.notice()}</>;
}

export function StoryOtherGame(props: {
  readonly opened: string;

  readonly shown: string;
  readonly situation: OtherGameSituation;
  readonly children: (notice: JSX.Element) => JSX.Element;
}): JSX.Element {
  return (
    <GameChoicesName name={props.opened}>
      {props.children(
        <OtherGameNotices situation={props.situation} shown={props.shown} />
      )}
    </GameChoicesName>
  );
}
