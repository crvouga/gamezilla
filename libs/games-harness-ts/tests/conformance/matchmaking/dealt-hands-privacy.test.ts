import { expect, test } from 'bun:test';
import {
  multiplayerCommandReply,
  sendMultiplayerCommand,
} from '@libs/game-matchmaking-harness-ts/multiplayer-commands';
import { opponentSearchView } from '@libs/game-matchmaking-harness-ts/opponent-seeking';
import { isTurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { deviceRowsOf } from '@libs/game-session-harness-ts/private-setup-observation';
import { openConformanceHarness } from '../../conformance-world';
import { present } from '../../present-value';
import { forEveryGame } from '../game-suite';
import { matched } from '../match-authority-world';

forEveryGame(
  import.meta.path,
  (game) => {
    if (!isTurnHarnessGame(game))
      throw new Error(`${game.label} has no turn fixtures`);
    test("each person's device holds their own hand and never the opponent's or the hidden state", async () => {
      await using s = await openConformanceHarness();
      const deal = game.fixtures.knownDeal;
      const [first, second] = deal?.hands ?? [];
      if (
        deal === undefined ||
        first?.black === undefined ||
        second?.white === undefined
      )
        throw new Error(`${game.label} writes no hands of its known deal`);
      const { match, people } = await matched(s, game);
      const white = present(people[0], 'people[0]');
      const black = present(people[1], 'people[1]');
      await s.apply(sendMultiplayerCommand, white, {
        name: 'playMultiplayerMove',
        args: {
          gameId: match.id,
          revision: 0,
          uci: present(
            game.fixtures.firstSideVictory[0],
            'game.fixtures.firstSideVictory[0]'
          ),
          requestId: 'first-move',
        },
      });
      expect((await s.read(multiplayerCommandReply, white))?.result.ok).toBe(
        true
      );
      await s.until((world) => opponentSearchView(world, black), {
        pred: (view) => view.game?.revision === 1,
      });
      const whiteRows = await s.read(deviceRowsOf, white);
      const blackRows = await s.read(deviceRowsOf, black);
      expect([
        whiteRows.includes(second.white),
        whiteRows.includes(first.black),
      ]).toEqual([true, false]);
      expect([
        blackRows.includes(second.white),
        blackRows.includes(first.black),
      ]).toEqual([false, true]);
      for (const rows of [whiteRows, blackRows])
        expect(rows.includes('"bag"')).toBe(false);
    }, 240_000);
  },
  ['dealt hands', 'two seats']
);
