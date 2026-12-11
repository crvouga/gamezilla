import {
  abortedByFirst,
  acceptedMoves,
  drawnByAgreement,
  pairMatchedGame,
  pairOf,
  refusal,
  resignedBySecond,
} from '@libs/game-matchmaking-harness-ts/matched-game-world';
import {
  givenGameSpace,
  openFindingAnOpponent,
} from '@libs/game-matchmaking-harness-ts/opponent-seeking';
import { defaultMatchChoice } from '@libs/game-matchmaking-shared-ts/match-choice';
import {
  signInWithGoogle,
  signInWithGoogleAsAccount,
} from '@libs/harness-ts/auth-actions';
import { signedInAccountOf } from '@libs/harness-ts/identity';
import { otherDevice as otherDeviceName } from '@libs/harness-ts/other-device';
import { backToTabs } from '@libs/harness-ts/shell-actions';
import {
  type HarnessWorld,
  isScenarioGuest,
} from '@libs/harness-ts/spec-world';
import { present } from '../present-value';
import { gameOf, turnGameOf } from './game-world';

export function timeControlFor(w: HarnessWorld, clock?: string) {
  const matchmaking = gameOf(w).shared.registration.capabilities.matchmaking;
  if (matchmaking === undefined)
    throw new Error(`${gameOf(w).label} offers no finding an opponent`);
  return clock === undefined
    ? defaultMatchChoice(matchmaking)
    : `${matchmaking.namespace}${clock}`;
}

export async function readyPeople(w: HarnessWorld, people: readonly string[]) {
  for (const person of people) {
    if (
      !isScenarioGuest(w, person) &&
      (await w.s.read(signedInAccountOf, person)) === null
    )
      await w.s.apply(signInWithGoogle, person);
    await w.s.apply(backToTabs, person);
    await w.s.apply(givenGameSpace, person);
  }
}

export async function pairedAt(
  w: HarnessWorld,
  first: string,
  second: string,
  clock?: string
) {
  const game = await pairMatchedGame(w, {
    people: readyPeople,
    first,
    second,
    timeControl: timeControlFor(w, clock),
  });
  for (const actor of [first, second])
    await w.s.apply(openFindingAnOpponent, actor, gameOf(w).shared.id);
  return game;
}

function victory(w: HarnessWorld): readonly string[] {
  return turnGameOf(w).fixtures.firstSideVictory;
}

export function firstMoveOf(w: HarnessWorld, actor: string): string {
  return present(
    victory(w)[pairOf(w).indexOf(actor)],
    'victory(w)[pairOf(w).indexOf(actor)]'
  );
}

export function victoryMoveAt(w: HarnessWorld, revision: number): string {
  const due = victory(w)[revision];
  if (due === undefined)
    throw new Error(`No victory move after ${String(revision)}`);
  return due;
}

export function nextVictoryMove(w: HarnessWorld, revision: number): string {
  const line = victory(w);
  return present(
    line[Math.min(revision, line.length - 1)],
    'line[Math.min(revision, line.length - 1)]'
  );
}

export function refusedMove(w: HarnessWorld): string {
  return present(
    turnGameOf(w).fixtures.refusedOpenings[0],
    'turnGameOf(w).fixtures.refusedOpenings[0]'
  );
}

export function firstMoves(w: HarnessWorld) {
  return acceptedMoves(w, victory(w).slice(0, 2));
}

export async function finishedAt(
  w: HarnessWorld,
  first: string,
  second: string,
  clock: string
) {
  await pairedAt(w, first, second, clock);
  await firstMoves(w);
  await resignedBySecond(w);
}

export async function abortedAt(
  w: HarnessWorld,
  first: string,
  second: string,
  clock: string
) {
  await pairedAt(w, first, second, clock);
  await abortedByFirst(w);
}

export async function drawnAfterFirstMoves(
  w: HarnessWorld,
  first: string,
  second: string,
  clock: string
) {
  await pairedAt(w, first, second, clock);
  await firstMoves(w);
  await drawnByAgreement(w);
}

export async function otherDevice(w: HarnessWorld, person: string) {
  const device = otherDeviceName(person);
  const account = await w.s.read(signedInAccountOf, person);
  const present = await w.s.read((s) => s.actors.has(device));
  const onDevice = present ? await w.s.read(signedInAccountOf, device) : null;
  if (onDevice === null || (account !== null && onDevice !== account))
    await w.s.apply(signInWithGoogleAsAccount, device, person);
  w.memo.set(`multiplayer:other:${person}`, device);
  return device;
}

export function actOnOtherDevice(
  w: HarnessWorld,
  person: string,
  device: string
) {
  w.memo.set(`matched-game:acting:${person}`, device);
}

export function actingDevice(w: HarnessWorld, person: string): string {
  return String(w.memo.get(`matched-game:acting:${person}`) ?? person);
}

export function seenOn(w: HarnessWorld, person: string): string {
  return String(w.memo.get(`multiplayer:other:${person}`) ?? person);
}

export function told(w: HarnessWorld, person: string, code: string) {
  return refusal(w, actingDevice(w, person), code);
}
