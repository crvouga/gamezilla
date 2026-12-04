import {
  establishGameSession,
  joinGameSessions,
  joinGameSessionsAsGuest,
} from '@libs/game-session-harness-ts/game-session-lineup';
import { gameSessionSeatName } from '@libs/game-session-harness-ts/game-session-reads';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import {
  attemptGameSession,
  configureGameSession,
} from '@libs/game-session-harness-ts/game-session-ui';
import { pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { partitioned } from '@libs/harness-ts/observations';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  LIGHT_CYCLES_RIDER_NAMES,
  type LightCyclesRiderName,
  lightCyclesRound,
} from './light-cycles-board-view';

export type LightCyclesCount = 2 | 3 | 4;
export type LightCyclesBotLevel = 'easy' | 'medium' | 'hard';

export type LightCyclesSeatHolder =
  | { readonly person: string }
  | { readonly bot: LightCyclesBotLevel }
  | { readonly open: true };

export type LightCyclesLineup = {
  readonly count: LightCyclesCount;
  readonly host: string;
  readonly seats: readonly LightCyclesSeatHolder[];
  readonly watchers: readonly string[];
  readonly guests: readonly string[];
  readonly practice: boolean;
  readonly target: number;
};

export const LIGHT_CYCLES_SIDES: readonly GameSide[] = [
  'white',
  'black',
  'red',
  'blue',
];
const GAME_IDS: Readonly<Record<LightCyclesCount, string>> = {
  2: 'light-cycles',
  3: 'light-cycles-3',
  4: 'light-cycles-4',
};
const SEAT_KEYS = ['first', 'second', 'third', 'fourth'] as const;
const COUNTDOWN_SHOWN_MS = 5000;

const lineups = new WeakMap<ProductHarness, LightCyclesLineup>();

export function lightCyclesGameId(count: LightCyclesCount): string {
  return GAME_IDS[count];
}

export function lightCyclesLineup(s: ProductHarness): LightCyclesLineup {
  const lineup = lineups.get(s);
  if (lineup === undefined)
    throw new Error('No Light Cycles game was set up in this scenario');
  return lineup;
}

export function rememberLineup(s: ProductHarness, lineup: LightCyclesLineup) {
  lineups.set(s, lineup);
}

export function personOf(
  s: ProductHarness,
  rider: LightCyclesRiderName
): string | null {
  const holder =
    lightCyclesLineup(s).seats[LIGHT_CYCLES_RIDER_NAMES.indexOf(rider)];
  return holder !== undefined && 'person' in holder ? holder.person : null;
}

export function everyone(s: ProductHarness): string[] {
  const lineup = lightCyclesLineup(s);
  return [
    ...new Set([
      lineup.host,
      ...lineup.seats.flatMap((holder) =>
        'person' in holder ? [holder.person] : []
      ),
      ...lineup.watchers,
      ...lineup.guests,
    ]),
  ];
}

export async function everyoneSeeing(s: ProductHarness): Promise<string[]> {
  if (lightCyclesLineup(s).practice) return everyone(s);
  return everyone(s).filter((person) => !isAway(s, person));
}

export function isAway(s: ProductHarness, person: string): boolean {
  return partitioned(s).some((pair) => pair.split('|').includes(person));
}

export function lightCyclesObserver(s: ProductHarness): string {
  const lineup = lightCyclesLineup(s);
  if (lineup.practice) return lineup.host;
  const seeing = [lineup.host, ...everyone(s)].find(
    (person) => !isAway(s, person)
  );
  if (seeing === undefined)
    throw new Error('Nobody in the space has a connection to see the game');
  return seeing;
}

export function ridingPeople(s: ProductHarness): string[] {
  return [
    ...new Set(
      lightCyclesLineup(s).seats.flatMap((holder) =>
        'person' in holder ? [holder.person] : []
      )
    ),
  ];
}

function seatChoice(holder: LightCyclesSeatHolder | undefined) {
  if (holder === undefined || 'open' in holder) return 'open';
  return 'person' in holder ? holder.person : 'bot';
}

async function awaitCountdown(s: ProductHarness): Promise<void> {
  for (const person of everyone(s))
    await pollUntil(
      s,
      async () => {
        const board = await lightCyclesRound(s, person);
        return board !== null && board.round >= 1 ? true : null;
      },
      {
        maxMs: COUNTDOWN_SHOWN_MS,
        stepMs: 25,
        description: `${person} sees the Light Cycles arena`,
      }
    );
}

async function prepare(
  s: ProductHarness,
  lineup: LightCyclesLineup
): Promise<void> {
  const gameId = lightCyclesGameId(lineup.count);
  const seats = Object.fromEntries(
    SEAT_KEYS.map((key, index) => [key, seatChoice(lineup.seats[index])])
  );
  await Promise.resolve(
    establishGameSession.act(s, gameId, {
      host: lineup.host,
      ...seats,
      watchers: lineup.watchers,
      ...(lineup.practice ? { guests: true } : {}),
      ...(lineup.target === 3 ? {} : { configuration: String(lineup.target) }),
      ready: false,
      active: false,
    })
  );
  for (const [index, holder] of lineup.seats.entries())
    if ('bot' in holder && holder.bot !== 'medium')
      await configureGameSession(s, lineup.host, {
        operation: 'difficulty',
        side: present(LIGHT_CYCLES_SIDES[index], 'LIGHT_CYCLES_SIDES[index]'),
        difficulty: holder.bot,
      });
  for (const guest of lineup.guests)
    await Promise.resolve(
      joinGameSessionsAsGuest.act(s, gameId, lineup.host, guest)
    );
  await rememberNames(s);
}

const started = new WeakSet<ProductHarness>();
const agreed = new WeakSet<ProductHarness>();

async function readyEveryone(s: ProductHarness): Promise<void> {
  if (agreed.has(s)) return;
  for (const person of ridingPeople(s))
    await configureGameSession(s, person, { operation: 'ready' });
  agreed.add(s);
}

const FILLERS = ['bob', 'carol', 'dave', 'eve'] as const;

export async function seatPerson(
  s: ProductHarness,
  person: string,
  index: number
): Promise<void> {
  const lineup = lightCyclesLineup(s);
  const side = present(LIGHT_CYCLES_SIDES[index], 'LIGHT_CYCLES_SIDES[index]');
  await Promise.resolve(
    joinGameSessions.act(
      s,
      lightCyclesGameId(lineup.count),
      lineup.host,
      person
    )
  );
  const id = (await readGameSessionScreen(s, person))?.me;
  if (id === undefined) throw new Error(`${person} sees no game session`);
  await configureGameSession(s, lineup.host, {
    operation: 'invite',
    side,
    person: id,
  });
  await configureGameSession(s, person, { operation: 'accept', side });
  const seats = [...lineup.seats];
  seats[index] = { person };
  rememberLineup(s, { ...lineup, seats });
  await rememberNames(s);
}

async function fillOpenSeats(s: ProductHarness) {
  for (const [index, holder] of lightCyclesLineup(s).seats.entries()) {
    if (!('open' in holder)) continue;
    const lineup = lightCyclesLineup(s);
    if (lineup.practice) {
      const seats = [...lineup.seats];
      seats[index] = { bot: 'medium' };
      rememberLineup(s, { ...lineup, seats });
      continue;
    }
    const person = FILLERS.find((name) => !everyone(s).includes(name));
    if (person === undefined) throw new Error('No person left to seat');
    await seatPerson(s, person, index);
  }
}

const names = new WeakMap<ProductHarness, Map<string, string>>();

async function rememberNames(s: ProductHarness): Promise<void> {
  const lineup = lightCyclesLineup(s);
  const shown = names.get(s) ?? new Map<string, string>();
  names.set(s, shown);
  for (const [index, holder] of lineup.seats.entries())
    if ('person' in holder)
      shown.set(
        holder.person,
        (
          (await gameSessionSeatName(
            s,
            lineup.host,
            present(LIGHT_CYCLES_SIDES[index], 'LIGHT_CYCLES_SIDES[index]')
          )) ?? ''
        ).trim()
      );
}

export function shownNameOf(
  s: ProductHarness,
  person: string
): Promise<string> {
  const name = names.get(s)?.get(person);
  if (name === undefined) throw new Error(`No name was shown for ${person}`);
  return Promise.resolve(name);
}

async function agree(s: ProductHarness, lineup: LightCyclesLineup) {
  if (!agreed.has(s)) await fillOpenSeats(s);
  await readyEveryone(s);
  await configureGameSession(s, lineup.host, { operation: 'start' });
  started.add(s);
  await awaitCountdown(s);
}

export type LightCyclesGameSetup = {
  readonly count: LightCyclesCount;
  readonly riders: Partial<
    Record<LightCyclesRiderName, string | { readonly bot: LightCyclesBotLevel }>
  >;
  readonly host?: string;
  readonly watchers?: readonly string[];
  readonly guests?: readonly string[];
  readonly target?: number;
  readonly practice?: boolean;
};

function lineupOf(setup: LightCyclesGameSetup): LightCyclesLineup {
  const seats = LIGHT_CYCLES_RIDER_NAMES.slice(0, setup.count).map(
    (name): LightCyclesSeatHolder => {
      const holder = setup.riders[name];
      if (holder === undefined) return { open: true };
      return typeof holder === 'string' ? { person: holder } : holder;
    }
  );
  const first = seats[0];
  return {
    count: setup.count,
    host:
      setup.host ??
      (first !== undefined && 'person' in first ? first.person : 'alice'),
    seats,
    watchers: setup.watchers ?? [],
    guests: setup.guests ?? [],
    practice: setup.practice ?? false,
    target: setup.target ?? 3,
  };
}

export const establishLightCyclesGame = scenarioAction({
  name: 'establishLightCyclesGame',
  act: async (s, setup: LightCyclesGameSetup, startNow: boolean = false) => {
    const lineup = lineupOf(setup);
    rememberLineup(s, lineup);
    await prepare(s, lineup);
    if (startNow) await agree(s, lineup);
  },
});

export function lightCyclesStarted(s: ProductHarness): boolean {
  return started.has(s);
}

export async function startedLightCycles(s: ProductHarness): Promise<void> {
  if (!started.has(s)) await agree(s, lightCyclesLineup(s));
}

export const startLightCyclesGame = scenarioAction({
  name: 'startLightCyclesGame',
  act: async (s) => {
    if (!started.has(s)) {
      await agree(s, lightCyclesLineup(s));
      return;
    }
    await Promise.resolve(
      attemptGameSession.act(s, lightCyclesLineup(s).host, {
        operation: 'start',
      })
    );
  },
});

export const readyLightCyclesGame = scenarioAction({
  name: 'readyLightCyclesGame',
  act: async (s) => {
    await fillOpenSeats(s);
    await readyEveryone(s);
  },
});

export const joinLightCycles = scenarioAction({
  name: 'joinLightCycles',
  act: async (s, person: string) => {
    const lineup = lightCyclesLineup(s);
    await Promise.resolve(
      joinGameSessions.act(
        s,
        lightCyclesGameId(lineup.count),
        lineup.host,
        person
      )
    );
    rememberLineup(s, { ...lineup, watchers: [...lineup.watchers, person] });
  },
});

const SEAT_PEOPLE = ['alice', 'bob', 'carol', 'dave'] as const;

export const establishEveryRiderReady = scenarioAction({
  name: 'establishEveryRiderReady',
  act: async (s, count: LightCyclesCount) => {
    const riders = Object.fromEntries(
      LIGHT_CYCLES_RIDER_NAMES.slice(0, count).map((name, index) => [
        name,
        present(SEAT_PEOPLE[index], 'SEAT_PEOPLE[index]'),
      ])
    );
    await Promise.resolve(establishLightCyclesGame.act(s, { count, riders }));
    await Promise.resolve(readyLightCyclesGame.act(s));
  },
});
