import { expect } from 'bun:test';
import {
  searchFor,
  viewerOf,
} from '@libs/game-matchmaking-harness-ts/matched-game-world';
import type { MultiplayerSearchView } from '@libs/game-matchmaking-harness-ts/multiplayer-reads';
import { multiplayerView } from '@libs/game-matchmaking-harness-ts/multiplayer-reads';
import { everInASpace } from '@libs/game-matchmaking-harness-ts/multiplayer-spaces';
import {
  findGameOpponent,
  findGameOpponentOutsideSpaces,
  openFindingAnOpponent,
} from '@libs/game-matchmaking-harness-ts/opponent-seeking';
import { dailyTimeControlId } from '@libs/game-matchmaking-shared-ts/time-control';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { gameOf } from './game-world';
import { actOnOtherDevice, readyPeople, timeControlFor } from './matched-game';

export function daily(days: number): string {
  return dailyTimeControlId(days);
}

export function clockShown(clock: string): string {
  const days = /^(\d+)d$/.exec(clock)?.[1];
  if (days === undefined) return clock;
  return days === '1' ? '1 day per move' : `${days} days per move`;
}

export async function seeking(w: HarnessWorld, actor: string, clock?: string) {
  await readyPeople(w, [actor]);
  await searchFor(w, actor, timeControlFor(w, clock));
  await w.s.apply(openFindingAnOpponent, actor, gameOf(w).shared.id);
}

export async function seek(
  w: HarnessWorld,
  actor: string,
  clock?: string,
  device = actor
) {
  actOnOtherDevice(w, actor, device);
  const outside = await w.s.read(everInASpace, device);
  return w.s.apply(
    outside ? findGameOpponentOutsideSpaces : findGameOpponent,
    device,
    gameOf(w).shared.id,
    timeControlFor(w, clock)
  );
}

function waitingAt(
  search: MultiplayerSearchView | null,
  timeControl?: string
): boolean {
  return (
    search?.standing === 'waiting' &&
    (timeControl === undefined || search.time_control === timeControl)
  );
}

export async function waiting(w: HarnessWorld, actor: string, clock?: string) {
  const device = viewerOf(w, actor);
  const timeControl =
    clock === undefined ? undefined : timeControlFor(w, clock);
  await w.s.until(async (s) =>
    waitingAt((await multiplayerView(s, device)).search, timeControl)
  );
  expect(
    waitingAt((await w.s.read(multiplayerView, device)).search, timeControl)
  ).toBe(true);
}

export async function notWaiting(w: HarnessWorld, actor: string) {
  const { search } = await w.s.read(multiplayerView, viewerOf(w, actor));
  expect(search?.standing ?? null).not.toBe('waiting');
}

export async function sameSearch(w: HarnessWorld, device: string) {
  const original = w.memo.get('multiplayer:original-search');
  if (original === undefined) throw new Error('No search was set up');
  await w.s.until(async (s) =>
    waitingAt((await multiplayerView(s, device)).search)
  );
  expect((await w.s.read(multiplayerView, device)).search).toEqual(
    original as MultiplayerSearchView
  );
}
