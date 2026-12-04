import { expect } from 'bun:test';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import {
  establishHearts,
  type HeartsLineup,
  passAnyThreeHeartsCards,
  passHeartsCards,
} from '@libs/hearts-harness-ts/hearts-actions';
import type { HeartsLine } from '@libs/hearts-harness-ts/hearts-lines';
import {
  type HeartsTable,
  lineAt,
} from '@libs/hearts-harness-ts/hearts-tables';
import {
  type HeartsView,
  heartsView,
} from '@libs/hearts-harness-ts/hearts-view';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';

export type HeartsWorld = Pick<HarnessWorld, 's' | 'memo'>;

const SETTLE_MS = 15_000;
const PLAN = 'hearts-plan';
const SET_UP = 'hearts-set-up';
const BEFORE = 'hearts-before';
export const SIDES: readonly GameSide[] = ['white', 'black', 'red', 'blue'];

type Plan = HeartsLineup & {
  readonly table?: HeartsTable;
  readonly stage?: string;
  readonly guards?: readonly ((w: HeartsWorld) => Promise<void>)[];
};

export function planned(w: HeartsWorld): Plan {
  return planOf(w);
}

function isObjectValue(value: unknown): boolean {
  return typeof value === 'object' && value !== null;
}

function isPlan(value: unknown): value is Plan {
  return isObjectValue(value);
}

function memoValue<Value>(
  w: HeartsWorld,
  key: string,
  isValue: (value: unknown) => value is Value
): Value | undefined {
  const value = w.memo.get(key);
  return isValue(value) ? value : undefined;
}

function planOf(w: HeartsWorld): Plan {
  return memoValue(w, PLAN, isPlan) ?? {};
}

export function sideNamed(name: string | undefined): GameSide {
  const side = SIDES.find((each) => each === name);
  if (side === undefined) throw new Error(`${name} is not a Hearts side`);
  return side;
}

export function plan(w: HeartsWorld, more: Plan): void {
  if (w.memo.get(SET_UP) === true)
    throw new Error('the Hearts table is already set up');
  const known = planOf(w);
  w.memo.set(PLAN, {
    ...known,
    ...more,
    guards: [...(known.guards ?? []), ...(more.guards ?? [])],
  });
}

export function guard(
  w: HeartsWorld,
  check: (w: HeartsWorld) => Promise<void>
) {
  plan(w, { guards: [check] });
}

function linesOf(known: Plan): {
  readonly line: HeartsLine | undefined;
  readonly then: readonly string[] | undefined;
} {
  if (known.table === undefined) return { line: known.line, then: known.then };
  const line = lineAt(known.table, known.stage ?? 'passed');
  if (known.away === undefined) return { line, then: known.then };
  const passed = known.table.stages['passed'] ?? 1;
  return {
    line: { ...line, history: line.history.slice(0, passed) },
    then: [...line.history.slice(passed), ...(known.then ?? [])],
  };
}

export function plannedLine(w: HeartsWorld): HeartsLine {
  const line = linesOf(planOf(w)).line;
  if (line === undefined) throw new Error('the table has no planned line');
  return line;
}

export function seated(w: HeartsWorld): Readonly<Record<GameSide, string>> {
  const seats = planOf(w).seats;
  return {
    white: String(seats?.white ?? 'alice'),
    black: String(seats?.black ?? 'bob'),
    red: String(seats?.red ?? 'carol'),
    blue: String(seats?.blue ?? 'dave'),
  };
}

export function people(w: HeartsWorld): readonly string[] {
  const seats = seated(w);
  return [
    ...SIDES.map((side) => seats[side]).filter(
      (seat) => seat !== 'bot' && seat !== 'open'
    ),
    ...(planOf(w).watchers ?? []),
  ];
}

export async function setUpTable(w: HeartsWorld): Promise<void> {
  if (w.memo.get(SET_UP) === true) return;
  const known = planOf(w);
  const { line, then } = linesOf(known);
  const { table: _table, stage: _stage, guards = [], ...lineup } = known;
  await w.s.apply(establishHearts, {
    ...lineup,
    ...(line === undefined ? {} : { line }),
    ...(then === undefined ? {} : { then }),
  });
  w.memo.set(SET_UP, true);
  for (const check of guards) await check(w);
  await remember(w);
}

export function sees(w: HeartsWorld, actor: string): Promise<HeartsView> {
  return w.s.read(heartsView, actor);
}

export function seesOnce(
  w: HeartsWorld,
  actor: string,
  pred: (view: HeartsView) => boolean
): Promise<HeartsView> {
  return w.s.until((s) => heartsView(s, actor), { maxMs: SETTLE_MS, pred });
}

export async function remember(w: HeartsWorld): Promise<void> {
  const views: Record<string, HeartsView> = {};
  for (const person of people(w)) views[person] = await sees(w, person);
  w.memo.set(BEFORE, views);
}

function isViewsByPerson(value: unknown): value is Record<string, HeartsView> {
  return isObjectValue(value);
}

export function remembered(w: HeartsWorld, actor: string): HeartsView {
  const view = memoValue(w, BEFORE, isViewsByPerson)?.[actor];
  if (view === undefined) throw new Error(`No earlier view of ${actor}`);
  return view;
}

export function held(view: HeartsView): readonly string[] {
  return view.hand.map((card) => card.card);
}

export function chosen(view: HeartsView): readonly string[] {
  return view.hand.filter((card) => card.chosen).map((card) => card.card);
}

export function trick(view: HeartsView): Partial<Record<GameSide, string>> {
  const cards: Partial<Record<GameSide, string>> = {};
  for (const side of SIDES) {
    const played = view.seats[side]?.played;
    if (played != null) cards[side] = played;
  }
  return cards;
}

export function facts(view: HeartsView, side: GameSide): readonly string[] {
  const seat = view.seats[side];
  if (seat === undefined) throw new Error(`${side} has no seat on the table`);
  return seat.facts;
}

export function score(view: HeartsView, side: GameSide): number {
  const shown = facts(view, side).find((fact) => /^Score \d+$/.test(fact));
  if (shown === undefined) throw new Error(`${side} shows no score`);
  return Number(shown.slice('Score '.length));
}

export function cardsHeldBy(view: HeartsView, side: GameSide): number {
  const shown = facts(view, side).find((fact) => /^\d+ cards?$/.test(fact));
  if (shown === undefined) throw new Error(`${side} shows no card count`);
  return Number.parseInt(shown, 10);
}

export function hasPassed(view: HeartsView, side: GameSide): boolean {
  return facts(view, side).includes('Passed');
}

export function deciding(view: HeartsView): GameSide | null {
  const marked = SIDES.filter((side) => view.seats[side]?.deciding === true);
  return marked.length === 1 ? present(marked[0], 'marked[0]') : null;
}

export async function holds(
  w: HeartsWorld,
  actor: string,
  cards: readonly string[]
): Promise<void> {
  const hand = held(await sees(w, actor));
  for (const card of cards) expect(hand).toContain(card);
}

const PASSED = 'hearts-passed';

export function sorted(cards: readonly string[]): string[] {
  return [...cards].sort();
}

function isPassedBy(
  value: unknown
): value is Partial<Record<GameSide, readonly string[]>> {
  return isObjectValue(value);
}

export function passedBy(
  w: HeartsWorld
): Partial<Record<GameSide, readonly string[]>> {
  return memoValue(w, PASSED, isPassedBy) ?? {};
}

export function sideOf(w: HeartsWorld, actor: string): GameSide {
  const seats = seated(w);
  const side = SIDES.find((each) => seats[each] === actor);
  if (side === undefined) throw new Error(`${actor} plays no seat`);
  return side;
}

export function noteChoice(
  w: HeartsWorld,
  actor: string,
  cards: readonly string[]
): void {
  w.memo.set(PASSED, { ...passedBy(w), [sideOf(w, actor)]: cards });
}

export async function pass(
  w: HeartsWorld,
  actor: string,
  cards?: readonly string[]
): Promise<void> {
  if (cards === undefined) await w.s.apply(passAnyThreeHeartsCards, actor);
  else await w.s.apply(passHeartsCards, actor, cards);
  const view = await seesOnce(w, actor, (v) => v.pass === null);
  noteChoice(w, actor, chosen(view));
}

export function shownOf(
  view: HeartsView,
  cards: readonly string[]
): readonly string[] {
  const written = sorted(cards).join('');
  return [
    ...cards.filter((card) => view.cardsOnPage.includes(card)),
    ...(cards.length > 0 && view.page.includes(written) ? [written] : []),
  ];
}
