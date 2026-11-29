import { expect } from 'bun:test';
import { Given, Then, When } from '@libs/harness-ts/define';
import type {
  LightCyclesCell,
  LightCyclesDirection,
  LightCyclesRiderName,
} from '@libs/light-cycles-harness-ts/light-cycles-board-view';
import {
  chooseBot,
  refusalTold,
} from '@libs/light-cycles-harness-ts/light-cycles-choices';
import {
  gameStatusText,
  type LightCyclesStage,
  reachLightCyclesStage,
  stageShown,
} from '@libs/light-cycles-harness-ts/light-cycles-game-actions';
import {
  establishLightCyclesGame,
  type LightCyclesBotLevel,
  type LightCyclesCount,
  lightCyclesLineup,
  shownNameOf,
  startLightCyclesGame,
} from '@libs/light-cycles-harness-ts/light-cycles-lineup';
import {
  customModeChosen,
  establishPractice,
  findPlayers,
  joinSpaceOf,
  pairPeopleUp,
  pickLightCyclesMode,
  riderFoundFor,
  startPractice,
  stillFindingPlayers,
} from '@libs/light-cycles-harness-ts/light-cycles-modes';
import {
  arenaShown,
  botShown,
  riderShown,
  seatShown,
  steeringShown,
} from '@libs/light-cycles-harness-ts/light-cycles-reads';
import {
  boxInBotRiders,
  placeLightCyclesArena,
  takeNextStep,
} from '@libs/light-cycles-harness-ts/light-cycles-riding-actions';
import { arrangeRoundWins } from '@libs/light-cycles-harness-ts/light-cycles-round-actions';

/** A countdown (3 s) and one step (100 ms): the next step comes within it. */
const NEXT_STEP_MS = 3200;
const RESULT_MS = 2000;
const SHOWN_MS = 5000;

Given(
  '{actor} has created a Light Cycles {lightCyclesMode} game session',
  (w, host: string, count: LightCyclesCount) =>
    w.s.apply(establishLightCyclesGame, {
      count,
      host,
      riders: { Comet: host },
    })
);
Given(
  '{actor} is setting up Light Cycles {lightCyclesMode} practice',
  (w, actor: string, count: LightCyclesCount) =>
    w.s.apply(establishPractice, {
      actor,
      count,
      level: 'medium',
      start: false,
    })
);
Given(
  "{actor}'s Light Cycles {lightCyclesMode} practice is under way with a {lightCyclesBotLevel} bot riding {lightCyclesRider}",
  async (
    w,
    ...[actor, count, level, rider]: [
      string,
      LightCyclesCount,
      LightCyclesBotLevel,
      LightCyclesRiderName,
    ]
  ) => {
    await w.s.apply(establishPractice, {
      actor,
      count,
      level: 'medium',
      start: false,
    });
    await w.s.apply(chooseBot, actor, rider, level);
    await w.s.apply(startLightCyclesGame);
    expect(await w.s.read(stageShown)).toBe('under way');
  }
);
When(
  '{actor} chooses a {lightCyclesBotLevel} bot to ride {lightCyclesRider}',
  (w, actor: string, level: LightCyclesBotLevel, rider: LightCyclesRiderName) =>
    w.s.apply(chooseBot, actor, rider, level)
);
Then(
  '{actor} sees {lightCyclesRider} shown as a {lightCyclesBotLevel} bot',
  async (
    w,
    actor: string,
    rider: LightCyclesRiderName,
    level: LightCyclesBotLevel
  ) => {
    expect(await w.s.read(botShown, actor, rider)).toEqual({
      bot: true,
      level,
    });
  }
);
Then(
  '{lightCyclesRider} is still shown as a {lightCyclesBotLevel} bot',
  async (w, rider: LightCyclesRiderName, level: LightCyclesBotLevel) => {
    const shown = await w.s.read((s) =>
      botShown(s, lightCyclesLineup(s).host, rider)
    );
    expect(shown).toEqual({ bot: true, level });
  }
);
Then(
  '{actor} cannot choose a bot to ride {lightCyclesRider}',
  async (w, actor: string, rider: LightCyclesRiderName) => {
    expect(await w.s.read(refusalTold, actor)).toBe(
      'choose Play Bots to play against a bot'
    );
    expect((await w.s.read(seatShown, actor, rider))?.kind).not.toBe('bot');
  }
);
Then(
  '{actor} cannot steer {lightCyclesRider} because a bot rides it',
  async (w, actor: string, rider: LightCyclesRiderName) => {
    expect((await w.s.read(steeringShown, actor, rider)).offered).toBe(false);
    expect((await w.s.read(seatShown, actor, rider))?.kind).toBe('bot');
  }
);

Given(
  "{actor}'s Light Cycles {lightCyclesMode} practice has a {lightCyclesBotLevel} bot riding {lightCyclesRider} at column {int}, row {int} heading {lightCyclesHeading}",
  async (
    w,
    ...[actor, count, level, rider, column, row, heading]: [
      string,
      LightCyclesCount,
      LightCyclesBotLevel,
      LightCyclesRiderName,
      number,
      number,
      LightCyclesDirection,
    ]
  ) => {
    await w.s.apply(establishPractice, { actor, count, level });
    await w.s.apply(placeLightCyclesArena, {
      placed: { [rider]: { column, row, heading, riding: true } },
    });
  }
);
Given('trails cover {lightCyclesCells}', (w, cells: LightCyclesCell[]) =>
  w.s.apply(placeLightCyclesArena, { anyTrails: cells })
);
When('the bot steers {lightCyclesRider}', (w) => w.s.apply(takeNextStep));
Then(
  "{lightCyclesRider}'s next step is {lightCyclesHeadings}",
  async (w, rider: LightCyclesRiderName, headings: LightCyclesDirection[]) => {
    const before = await w.s.read(riderShown, rider);
    const after = await w.s.until((s) => riderShown(s, rider), {
      maxMs: NEXT_STEP_MS,
      pred: (seen) => seen.column !== before.column || seen.row !== before.row,
    });
    expect(headings).toContain(after.heading);
  }
);

When(
  '{actor} starts Light Cycles {lightCyclesMode} practice against a {lightCyclesBotLevel} bot',
  (w, actor: string, count: LightCyclesCount, level: LightCyclesBotLevel) =>
    w.s.apply(startPractice, actor, count, level)
);
Then(
  'the {lightCyclesRound} round counts down with {actor} riding {lightCyclesRider} and the bot riding {lightCyclesRider}',
  async (
    w,
    ...[round, actor, rider, botRider]: [
      number,
      string,
      LightCyclesRiderName,
      LightCyclesRiderName,
    ]
  ) => {
    const board = await w.s.read(arenaShown, actor);
    expect(board).toMatchObject({ round, phase: 'countdown' });
    expect(
      board.riders
        .filter((shown) => shown.steeredHere)
        .map((shown) => shown.name)
    ).toEqual([rider]);
    expect((await w.s.read(seatShown, actor, botRider))?.kind).toBe('bot');
  }
);
Given(
  "{actor}'s Light Cycles {lightCyclesMode} practice is riding with {lightCyclesRider} at column {int}, row {int} heading {lightCyclesHeading}",
  async (
    w,
    ...[actor, count, rider, column, row, heading]: [
      string,
      LightCyclesCount,
      LightCyclesRiderName,
      number,
      number,
      LightCyclesDirection,
    ]
  ) => {
    await w.s.apply(establishPractice, {
      actor,
      count,
      level: 'medium',
    });
    await w.s.apply(placeLightCyclesArena, {
      placed: { [rider]: { column, row, heading, riding: true } },
    });
  }
);
// regression: game-session-navigation-offline-or-watching
Given(
  "{actor}'s Light Cycles {lightCyclesMode} practice has {lightCyclesRider} on {int} round wins against a {lightCyclesBotLevel} bot with a target score of {int}",
  async (
    w,
    ...[actor, count, rider, wins, level, target]: [
      string,
      LightCyclesCount,
      LightCyclesRiderName,
      number,
      LightCyclesBotLevel,
      number,
    ]
  ) => {
    await w.s.apply(establishPractice, { actor, count, level, target });
    await w.s.apply(arrangeRoundWins, { [rider]: wins });
    // The bot's rider is about to crash, whatever the bot steers.
    await w.s.apply(boxInBotRiders);
  }
);
Then(
  '{actor} sees {lightCyclesRider}, ridden by {actor}, won the Light Cycles game',
  async (w, actor: string, rider: LightCyclesRiderName, person: string) => {
    const status = await w.s.until((s) => gameStatusText(s, actor), {
      maxMs: RESULT_MS,
      pred: (text) => text.includes(`${rider} wins by`),
    });
    expect(status).toContain(
      `${rider}: ${await w.s.read(shownNameOf, person)}.`
    );
  }
);
Given(
  "{actor}'s Light Cycles {lightCyclesMode} practice is {lightCyclesStage}",
  async (
    w,
    actor: string,
    count: LightCyclesCount,
    stage: LightCyclesStage
  ) => {
    await w.s.apply(establishPractice, {
      actor,
      count,
      level: 'medium',
    });
    await w.s.apply(reachLightCyclesStage, stage);
    expect(await w.s.read(stageShown)).toBe(stage);
  }
);
Then(
  "{actor}'s Light Cycles {lightCyclesMode} practice is still {lightCyclesStage}",
  async (w, actor: string, _count: number, stage: LightCyclesStage) => {
    expect(await w.s.read(stageShown, actor)).toBe(stage);
  }
);

Given("{actor} has joined {actor}'s space", (w, person: string, host: string) =>
  w.s.apply(joinSpaceOf, person, host)
);
When(
  '{actor} chooses Light Cycles {lightCyclesMode} for a game session',
  (w, host: string, count: LightCyclesCount) =>
    w.s.apply(pickLightCyclesMode, host, count)
);
Then(
  '{actor} and {actor} see Light Cycles {lightCyclesMode} chosen for the game session',
  async (w, first: string, second: string, count: LightCyclesCount) => {
    for (const actor of [first, second])
      await w.s.until((s) => customModeChosen(s, actor, count), {
        maxMs: SHOWN_MS,
        pred: Boolean,
      });
  }
);
Given(
  '{actor}, {actor} and {actor} are finding players for Light Cycles {lightCyclesMode}',
  (w, ...[a, b, c, count]: [string, string, string, LightCyclesCount]) =>
    w.s.apply(findPlayers, [a, b, c], count)
);
Given(
  '{actor} and {actor} are finding players for Light Cycles {lightCyclesMode}',
  (w, ...[a, b, count]: [string, string, LightCyclesCount]) =>
    w.s.apply(findPlayers, [a, b], count)
);
Given(
  '{actor} is finding players for Light Cycles {lightCyclesMode}',
  (w, actor: string, count: LightCyclesCount) =>
    w.s.apply(findPlayers, [actor], count)
);
When('people are paired up', (w) => w.s.apply(pairPeopleUp));
Then(
  '{actor}, {actor} and {actor} each ride a different one of {lightCyclesRiders}',
  async (
    w,
    ...[a, b, c, riders]: [string, string, string, LightCyclesRiderName[]]
  ) => {
    const ridden = [];
    for (const person of [a, b, c])
      ridden.push(await w.s.read(riderFoundFor, person));
    expect(new Set(ridden)).toEqual(new Set(riders));
  }
);
Then(
  '{actor}, {actor} and {actor} are still finding players',
  async (w, ...people: [string, string, string]) => {
    for (const person of people)
      expect(await w.s.read(stillFindingPlayers, person)).toBe(true);
  }
);
