import { expect, test } from 'bun:test';
import { hostedSpaceId } from '@libs/game-matchmaking-harness-ts/multiplayer-spaces';
import { establishGameSession } from '@libs/game-session-harness-ts/game-session-lineup';
import type { TurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { isTurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import {
  deviceRowsOf,
  roomHistorySentTo,
} from '@libs/game-session-harness-ts/private-setup-observation';
import type { OpenHarness } from '@libs/harness-ts/open-harness';
import { openConformanceHarness } from '../../conformance-world';
import { forEveryGame } from '../game-suite';

function knownDeal(game: TurnHarnessGame) {
  const deal = game.fixtures.knownDeal;
  const first = deal?.hands?.[0];
  if (
    deal === undefined ||
    first?.white === undefined ||
    first.black === undefined
  )
    throw new Error(`${game.label} writes no first hands of its known deal`);
  return { white: first.white, black: first.black, hidden: deal.hidden };
}

function bagPrefixOf(hidden: string): string {
  const parsed: unknown = JSON.parse(hidden);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('bag' in parsed) ||
    !Array.isArray(parsed.bag)
  )
    throw new Error('the hidden state has no bag of numbers');
  return parsed.bag.slice(0, 12).join(',');
}

async function sentTo(s: OpenHarness, actor: string): Promise<string> {
  const spaceId = await s.read(hostedSpaceId, 'alice');
  if (spaceId === null) throw new Error('Alice hosts no space');
  return s.read(roomHistorySentTo, actor, spaceId);
}

forEveryGame(
  import.meta.path,
  (game) => {
    if (!isTurnHarnessGame(game))
      throw new Error(`${game.label} has no turn fixtures`);
    test('each person receives their own hand alone; a watcher none; nobody the hidden state', async () => {
      await using s = await openConformanceHarness();
      await s.apply(establishGameSession, game.shared.id, {
        watchers: ['carol'],
      });
      const { white, black, hidden } = knownDeal(game);
      const received = {
        alice: `${await sentTo(s, 'alice')}${await s.read(deviceRowsOf, 'alice')}`,
        bob: `${await sentTo(s, 'bob')}${await s.read(deviceRowsOf, 'bob')}`,
        carol: `${await sentTo(s, 'carol')}${await s.read(deviceRowsOf, 'carol')}`,
      };
      expect([
        received.alice.includes(white),
        received.alice.includes(black),
      ]).toEqual([true, false]);
      expect([
        received.bob.includes(white),
        received.bob.includes(black),
      ]).toEqual([false, true]);
      expect([
        received.carol.includes(white),
        received.carol.includes(black),
      ]).toEqual([false, false]);
      const bag = bagPrefixOf(hidden);
      for (const text of Object.values(received)) {
        expect(text.includes(hidden)).toBe(false);
        expect(text.includes(bag)).toBe(false);
      }
    }, 240_000);

    test("practising against a bot, the creator's device holds the deal; a watcher receives none of it", async () => {
      await using s = await openConformanceHarness();
      await s.apply(establishGameSession, game.shared.id, {
        second: 'bot',
        watchers: ['carol'],
      });
      const { white, black, hidden } = knownDeal(game);
      const alice = `${await sentTo(s, 'alice')}${await s.read(deviceRowsOf, 'alice')}`;
      const carol = `${await sentTo(s, 'carol')}${await s.read(deviceRowsOf, 'carol')}`;
      expect([alice.includes(white), alice.includes(black)]).toEqual([
        true,
        true,
      ]);
      expect([
        carol.includes(white),
        carol.includes(black),
        carol.includes(hidden),
      ]).toEqual([false, false, false]);
    }, 240_000);
  },
  ['dealt hands', 'two seats']
);
