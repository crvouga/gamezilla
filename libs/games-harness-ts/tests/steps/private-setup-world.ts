import { expect } from 'bun:test';
import {
  inMatchedGame,
  ownerOf,
  pairOf,
  sameBoards,
} from '@libs/game-matchmaking-harness-ts/matched-game-world';
import {
  awaitGameMatchChoosingSetups,
  givenOpponentSearch,
} from '@libs/game-matchmaking-harness-ts/multiplayer-fixtures';
import { multiplayerView } from '@libs/game-matchmaking-harness-ts/multiplayer-reads';
import {
  arrangeGameSessionPrivateSetup,
  gameSessionPrivateSetupShown,
} from '@libs/game-session-harness-ts/game-session-private-setup';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import {
  arrangeMatchedPrivateSetup,
  chooseMatchedPrivateSetup,
  matchedPrivateSetupStatus,
  ownMatchedPrivateSetup,
} from '@libs/game-session-harness-ts/matched-game-private-setup';
import { playedRulesOf } from '@libs/game-session-harness-ts/played-rules';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import type { GameSetups } from '@pkgs/turn-game-shared-ts/game-rules';
import { identityOf } from './game-session-set-up-world';
import { before, sideOf, turnGameOf } from './game-world';
import { readyPeople, timeControlFor } from './matched-game';

export const INCOMPLETE = 'Your private setup is incomplete.';

export function knownSetups(w: HarnessWorld): GameSetups {
  const setups = turnGameOf(w).fixtures.setups;
  if (setups === undefined)
    throw new Error(`${turnGameOf(w).label} names no private setups`);
  return setups;
}

export async function sideOfPerson(
  w: HarnessWorld,
  actor: string
): Promise<'white' | 'black'> {
  if (!inMatchedGame(w)) {
    if ((await w.s.read(readGameSessionScreen, actor)) !== null)
      return sideOf(w, actor);
    const id = await identityOf(w, actor);
    const game = before(w).current;
    if (game?.white.person === id) return 'white';
    if (game?.black.person === id) return 'black';
    throw new Error(`${actor} plays no side`);
  }
  const index = pairOf(w).indexOf(actor);
  if (index < 0) throw new Error(`${actor} plays no side`);
  return index === 0 ? 'white' : 'black';
}

export async function knownSetupOf(
  w: HarnessWorld,
  actor: string
): Promise<string> {
  return knownSetups(w)[await sideOfPerson(w, actor)];
}

const heldKey = (actor: string) => `private-setup:held:${actor}`;

export async function setupOf(w: HarnessWorld, actor: string): Promise<string> {
  const held = w.memo.get(heldKey(actor));
  return typeof held === 'string' ? held : knownSetupOf(w, actor);
}

export async function opposingSetups(
  w: HarnessWorld,
  actor: string,
  other: string
): Promise<readonly [string, string]> {
  const otherSide = await sideOfPerson(w, other);
  const held = (person: string, side: 'white' | 'black') => {
    const setup = w.memo.get(heldKey(person));
    return typeof setup === 'string' ? setup : knownSetups(w)[side];
  };
  return [
    held(actor, otherSide === 'white' ? 'black' : 'white'),
    held(other, otherSide),
  ];
}

export function rememberSetup(w: HarnessWorld, actor: string, setup: string) {
  w.memo.set(heldKey(actor), setup);
}

export async function arrangeKnownSetup(w: HarnessWorld, actor: string) {
  const setup = await knownSetupOf(w, actor);
  await w.s.apply(
    inMatchedGame(w)
      ? arrangeMatchedPrivateSetup
      : arrangeGameSessionPrivateSetup,
    actor,
    setup
  );
  rememberSetup(w, actor, setup);
}

export async function setupStatusOf(
  w: HarnessWorld,
  actor: string
): Promise<string | null> {
  return inMatchedGame(w)
    ? w.s.read(matchedPrivateSetupStatus, actor)
    : (await w.s.read(gameSessionPrivateSetupShown, actor)).status;
}

export async function leaveSetupIncomplete(w: HarnessWorld, actor: string) {
  await w.s.apply(
    inMatchedGame(w)
      ? arrangeMatchedPrivateSetup
      : arrangeGameSessionPrivateSetup,
    actor,
    null
  );
  expect(await setupStatusOf(w, actor)).toBe(INCOMPLETE);
}

async function shownReady(w: HarnessWorld, actor: string) {
  const side = await sideOfPerson(w, actor);
  await w.s.until(async (s) => (await multiplayerView(s, actor)).game, {
    pred: (game) => game?.setup_ready?.split(',').includes(side) === true,
  });
}

export async function chosenSetup(w: HarnessWorld, actor: string) {
  await arrangeKnownSetup(w, actor);
  await w.s.apply(chooseMatchedPrivateSetup, actor);
  await shownReady(w, actor);
  await w.s.until((world) => ownMatchedPrivateSetup(world, actor), {
    pred: (own) => own !== null,
  });
}

export async function pairedChoosingSetups(
  w: HarnessWorld,
  first: string,
  second: string,
  clock: string
) {
  const timeControl = timeControlFor(w, clock);
  await readyPeople(w, [first, second]);
  await w.s.apply(givenOpponentSearch, first, timeControl);
  await w.s.advanceTime(1);
  await w.s.apply(givenOpponentSearch, second, timeControl);
  await w.s.apply(awaitGameMatchChoosingSetups, first, second, true);
  const game = await sameBoards(w, first, second);
  expect(game.white_id).toBe(await ownerOf(w, first));
  expect(game.setup_ready).toBe('');
  w.memo.set('multiplayer:game', game);
  w.memo.set('multiplayer:pair', [first, second]);
}

export function revealedAfter(w: HarnessWorld, ply: number): string {
  return playedRulesOf(turnGameOf(w)).replay(
    turnGameOf(w).fixtures.firstSideVictory,
    ply
  );
}
