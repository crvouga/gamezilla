import { operateGameSessionControls } from '@libs/game-session-harness-ts/game-session-controls';
import {
  establishGameSession,
  type GameSessionSeat,
} from '@libs/game-session-harness-ts/game-session-lineup';
import {
  GAME_SESSION_BOARD,
  gameSessionBoardTakes,
  playOnGameSessionBoard,
} from '@libs/game-session-harness-ts/game-session-moves';
import {
  type GameSessionShown,
  readGameSessionScreen,
} from '@libs/game-session-harness-ts/game-session-screen';
import {
  chooseGameSession,
  configureGameSession,
} from '@libs/game-session-harness-ts/game-session-ui';
import { partition, restoreActorConnection } from '@libs/harness-ts/actions';
import { actorPage } from '@libs/harness-ts/actor-page';
import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { signedInAccountOf } from '@libs/harness-ts/identity';
import { backToTabs } from '@libs/harness-ts/shell-actions';
import {
  joinFromPrompt,
  openSpaceLink,
} from '@libs/spaces-harness-ts/space-actions';
import { expectJoinPrompt } from '@libs/spaces-harness-ts/space-ui';
import { readSpaceLink } from '@libs/spaces-harness-ts/spaces-ui-reads';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { type HeartsLine, heartsLineDraws } from './hearts-lines';
import { type HeartsView, heartsView } from './hearts-view';

const CATCH_UP_MS = 30_000;
const STAND_IN_WAIT_MS = 300_000;
const WAIT_STEP_MS = 500;
const STAND_IN_POLLS = STAND_IN_WAIT_MS / WAIT_STEP_MS;

export type HeartsLineup = {
  readonly host?: string;
  readonly seats?: Readonly<Partial<Record<GameSide, GameSessionSeat>>>;
  readonly watchers?: readonly string[];
  readonly members?: readonly string[];
  readonly ready?: boolean;
  readonly active?: boolean;
  readonly line?: HeartsLine;
  readonly away?: GameSide;
  readonly back?: boolean;
  readonly then?: readonly string[];
};

type Seats = Readonly<Record<GameSide, GameSessionSeat>>;

function seatsOf(lineup: HeartsLineup): Seats {
  return {
    white: lineup.seats?.white ?? 'alice',
    black: lineup.seats?.black ?? 'bob',
    red: lineup.seats?.red ?? 'carol',
    blue: lineup.seats?.blue ?? 'dave',
  };
}

function isPerson(seat: GameSessionSeat): boolean {
  return seat !== 'bot' && seat !== 'open';
}

async function gameOf(
  s: ProductHarness,
  actor: string
): Promise<GameSessionShown> {
  const game = (await readGameSessionScreen(s, actor))?.current;
  if (game == null) throw new Error(`${actor} sees no Hearts game`);
  return game;
}

async function movesSeen(s: ProductHarness, actor: string): Promise<number> {
  return (await readGameSessionScreen(s, actor))?.current?.moves.length ?? 0;
}

async function signIn(s: ProductHarness, person: string): Promise<void> {
  if ((await signedInAccountOf(s, person)) === null)
    await Promise.resolve(signInWithGoogle.act(s, person));
  await Promise.resolve(backToTabs.act(s, person));
}

async function joinSpace(
  s: ProductHarness,
  host: string,
  person: string
): Promise<void> {
  const link = await readSpaceLink(s, host);
  if (link === null) throw new Error(`${host} is not in a space`);
  await signIn(s, person);
  await Promise.resolve(openSpaceLink.act(s, person, link));
  await expectJoinPrompt(s, person, link);
  await Promise.resolve(joinFromPrompt.act(s, person));
}

async function untilSeen(
  s: ProductHarness,
  observer: string,
  holds: (view: HeartsView) => boolean,
  description: string
): Promise<void> {
  let seen: HeartsView | null = null;
  for (let poll = 0; poll <= STAND_IN_POLLS; poll += 1) {
    seen = await heartsView(s, observer);
    if (holds(seen)) return;
    await s.session.advanceTime(WAIT_STEP_MS);
    await s.harness.drainServerFetch();
  }
  const last =
    seen === null
      ? 'nothing'
      : JSON.stringify({
          standIns: seen.standIns,
          committed: seen.committed,
          moves: seen.screen.current?.moves.length,
          status: seen.screen.current?.status,
          error: seen.screen.error,
        });
  throw new Error(
    `Hearts: ${description} never happened; ${observer} saw ${last}`
  );
}

async function backOnline(s: ProductHarness, person: string): Promise<void> {
  await Promise.resolve(restoreActorConnection.act(s, person));
  await pollUntil(
    s,
    async () =>
      (await readGameSessionScreen(s, person))?.connected === true
        ? true
        : null,
    { maxMs: CATCH_UP_MS, stepMs: 10, description: `${person} reconnects` }
  );
}

async function playThen(
  s: ProductHarness,
  observer: string,
  seats: Seats,
  then: readonly string[]
): Promise<void> {
  for (const proposal of then) {
    const game = await gameOf(s, observer);
    const moves = game.moves.length;
    if (proposal === '*') {
      await untilSeen(
        s,
        observer,
        (view) => (view.screen.current?.moves.length ?? 0) > moves,
        'the stand-in card'
      );
      continue;
    }
    const mover = seats[game.turn];
    if (!isPerson(mover)) throw new Error(`${game.turn} has no person to play`);
    await configureGameSession(s, String(mover), {
      operation: 'move',
      uci: proposal,
      ply: moves,
    });
  }
}

function establishment(host: string, seats: Seats, lineup: HeartsLineup) {
  const line = lineup.line;
  return {
    host,
    first: seats.white,
    second: seats.black,
    third: seats.red,
    fourth: seats.blue,
    watchers: lineup.watchers ?? [],
    ...(lineup.ready === undefined ? {} : { ready: lineup.ready }),
    ...(lineup.active === undefined ? {} : { active: lineup.active }),
    ...(line === undefined
      ? {}
      : { draws: heartsLineDraws(line), history: line.history }),
  };
}

export const establishHearts = scenarioAction({
  name: 'establishHearts',
  act: async (s, lineup: HeartsLineup = {}) => {
    const host = lineup.host ?? 'alice';
    const seats = seatsOf(lineup);
    await Promise.resolve(
      establishGameSession.act(s, 'hearts', establishment(host, seats, lineup))
    );
    if (lineup.active === false) return;
    if (lineup.away !== undefined) {
      const side = lineup.away;
      const person = String(seats[side]);
      await Promise.resolve(partition.act(s, person));
      await untilSeen(
        s,
        host,
        (view) => view.standIns.includes(side),
        `a stand-in for ${side}`
      );
      if (lineup.back === true) await backOnline(s, person);
    }
    await playThen(s, host, seats, lineup.then ?? []);
    for (const member of lineup.members ?? []) await joinSpace(s, host, member);
  },
});

type DriverNode = ReturnType<Awaited<ReturnType<typeof actorUi>>['get']>;

async function press(node: DriverNode, keyboard: boolean): Promise<void> {
  if (keyboard) await node.key('enter');
  else await node.tap();
}

export const passHeartsCards = scenarioAction<
  [actor: string, cards: readonly string[], keyboard?: boolean]
>({
  name: 'passHeartsCards',
  act: async (s, actor, cards, keyboard = false) => {
    const view = await heartsView(s, actor);
    const held = new Map(view.hand.map((card) => [card.card, card]));
    const takes =
      view.pass !== null &&
      cards.length === 3 &&
      cards.every((card) => held.get(card)?.allowed === true);
    if (!takes) {
      await chooseGameSession(s, actor, {
        operation: 'commit',
        commitment: cards.join(''),
        ply: await movesSeen(s, actor),
      });
      return;
    }
    const ui = await actorUi(s, actor);
    for (const card of cards) {
      if (held.get(card)?.chosen === true) continue;
      await press(ui.get(`${GAME_SESSION_BOARD}-card-${card}`), keyboard);
      await s.session.waitForIdle();
    }
    await playOnGameSessionBoard(s, actor, async () => {
      await press(ui.get(`${GAME_SESSION_BOARD}-pass`), keyboard);
      return 'made';
    });
  },
});

export const passAnyThreeHeartsCards = scenarioAction({
  name: 'passAnyThreeHeartsCards',
  act: async (s, actor: string) => {
    const hand = (await heartsView(s, actor)).hand.map((card) => card.card);
    await Promise.resolve(passHeartsCards.act(s, actor, hand.slice(-3)));
  },
});

export const playHeartsCard = scenarioAction<
  [actor: string, card: string, keyboard?: boolean]
>({
  name: 'playHeartsCard',
  act: async (s, actor, card, keyboard = false) => {
    const view = await heartsView(s, actor);
    const shown = view.hand.find((each) => each.card === card);
    if (
      shown?.allowed !== true ||
      view.pass !== null ||
      !(await gameSessionBoardTakes(s, actor, card))
    ) {
      await chooseGameSession(s, actor, {
        operation: 'move',
        uci: card,
        ply: await movesSeen(s, actor),
      });
      return;
    }
    const target = (await actorUi(s, actor)).get(
      `${GAME_SESSION_BOARD}-card-${card}`
    );
    await playOnGameSessionBoard(s, actor, async () => {
      await press(target, keyboard);
      return 'made';
    });
  },
});

export const playFirstAllowedHeartsCard = scenarioAction({
  name: 'playFirstAllowedHeartsCard',
  act: async (s, actor: string) => {
    const card = await pollUntil(
      s,
      async () =>
        (await heartsView(s, actor)).hand.find((each) => each.allowed)?.card ??
        null,
      {
        maxMs: CATCH_UP_MS,
        description: `${actor} to see a card they may play`,
        actor,
      }
    );
    await Promise.resolve(playHeartsCard.act(s, actor, card));
  },
});

export const playLastHeartsCard = scenarioAction({
  name: 'playLastHeartsCard',
  act: async (s, actor: string) => {
    const hand = (await heartsView(s, actor)).hand;
    if (hand.length !== 1)
      throw new Error(`${actor} holds ${hand.length} cards`);
    await Promise.resolve(
      playHeartsCard.act(s, actor, present(hand[0], 'hand[0]').card)
    );
  },
});

export const playDealsLastCard = scenarioAction({
  name: 'playDealsLastCard',
  act: async (s, observer: string) => {
    const game = await gameOf(s, observer);
    const person = game[game.turn].person;
    for (const actor of s.actors.keys())
      if ((await readGameSessionScreen(s, actor))?.me === person) {
        await Promise.resolve(playLastHeartsCard.act(s, actor));
        return;
      }
    throw new Error('nobody plays the last card');
  },
});

export const letStandInPass = scenarioAction({
  name: 'letStandInPass',
  act: (s, observer: string, side: GameSide) =>
    untilSeen(
      s,
      observer,
      (view) => view.seats[side]?.facts.includes('Choosing') === false,
      `${side}'s stand-in passing`
    ),
});

export const letStandInPlay = scenarioAction({
  name: 'letStandInPlay',
  act: async (s, observer: string, side: GameSide) => {
    const game = await gameOf(s, observer);
    if (game.turn !== side) throw new Error(`it is not ${side}'s turn`);
    const moves = game.moves.length;
    await untilSeen(
      s,
      observer,
      (view) => (view.screen.current?.moves.length ?? 0) > moves,
      `${side}'s stand-in card`
    );
  },
});

export const stayOffline = scenarioAction({
  name: 'stayOffline',
  act: async (s, person: string, ms: number) => {
    await Promise.resolve(partition.act(s, person));
    await s.session.advanceTime(ms);
    await s.harness.drainServerFetch();
  },
});

export const comeBackOnline = scenarioAction({
  name: 'comeBackOnline',
  act: backOnline,
});

export const takeBackHeartsSide = scenarioAction({
  name: 'takeBackHeartsSide',
  act: (s, actor: string) =>
    operateGameSessionControls(s, actor, { operation: 'reclaim' }),
});

export const playHeartsUntilLastCard = scenarioAction({
  name: 'playHeartsUntilLastCard',
  act: async (s, actor: string) => {
    for (let turn = 0; turn < 2000; turn += 1) {
      const view = await heartsView(s, actor);
      if (view.pass !== null) {
        await Promise.resolve(passAnyThreeHeartsCards.act(s, actor));
        continue;
      }
      if (view.hand.some((card) => card.allowed)) {
        if (view.hand.length === 1) return;
        await Promise.resolve(playFirstAllowedHeartsCard.act(s, actor));
        continue;
      }
      await s.session.advanceTime(WAIT_STEP_MS);
      await s.harness.drainServerFetch();
    }
    throw new Error('the deal never reached the last card');
  },
});

export const listenToHearts = scenarioAction({
  name: 'listenToHearts',
  act: async (s, actor: string) => {
    await actorPage(s, actor);
  },
});

export const HEARTS_ACTIONS = [
  establishHearts,
  passHeartsCards,
  passAnyThreeHeartsCards,
  playHeartsCard,
  playFirstAllowedHeartsCard,
  playLastHeartsCard,
  playDealsLastCard,
  letStandInPass,
  letStandInPlay,
  stayOffline,
  comeBackOnline,
  takeBackHeartsSide,
  playHeartsUntilLastCard,
  listenToHearts,
];
