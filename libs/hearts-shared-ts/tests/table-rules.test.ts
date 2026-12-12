import { expect, test } from 'bun:test';
import {
  cardPoints,
  DECK,
  dealPoints,
} from '@libs/hearts-shared-ts/hearts-cards';
import { decodeHearts } from '@libs/hearts-shared-ts/hearts-position';
import { heartsRules } from '@libs/hearts-shared-ts/hearts-rules';
import { dealScores, matchOver } from '@libs/hearts-shared-ts/hearts-tricks';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { SUITS_DEAL } from './hearts-deals';
import { finished, newTable, playBots } from './hearts-table';

const setup = present(heartsRules.configuration, 'Hearts table options');
const classic = heartsRules.initial();
test('existing positions and pass records stay classic and a pass cannot switch formats', () => {
  expect(setup.apply(classic, 'classic')).toBe('hearts:1:pass:0,0,0,0:-::-');
  expect(heartsRules.replay(['pass:white'], 1)).toBe(
    'hearts:1:play:0,0,0,0:0::-'
  );
  expect(setup.apply(classic, 'spot:single')).toBeNull();
  expect(heartsRules.recognizes(classic + ':bogus')).toBe(false);
  expect(heartsRules.play(classic, 'pass:white:spot', '', [])).toBeNull();
  expect(setup.apply(heartsRules.replay(['pass:white'], 1), 'spot')).toBeNull();
  expect(heartsRules.recognizes('hearts:2:pass:0,0,0,0:-::-:single')).toBe(
    false
  );
});

test('Spot Hearts prices every pip and awards the whole pot for a moon', () => {
  expect([
    cardPoints('2H', 'spot'),
    cardPoints('JH', 'spot'),
    cardPoints('AH', 'spot'),
    cardPoints('QS', 'spot'),
  ]).toEqual([2, 11, 14, 25]);
  expect(DECK.reduce((sum, c) => sum + cardPoints(c, 'spot'), 0)).toBe(
    dealPoints('spot')
  );
  expect(dealScores([0, 129, 0, 0], 'spot')).toEqual([129, 0, 129, 129]);
  expect(dealScores([26, 0, 53, 50], 'spot')).toEqual([26, 0, 53, 50]);
  expect(matchOver([499, 100, 20, 82], 'spot')).toBe(false);
  expect(matchOver([500, 100, 20, 82], 'spot')).toBe(true);
});

for (const format of ['single', 'spot'] as const) {
  test(`${format} survives hidden resolution, saved actions, replay and a rematch`, () => {
    const initial = present(setup.apply(classic, format), 'configured table');
    const table = newTable(SUITS_DEAL, initial);
    playBots(table, () => 0.43);
    expect(finished(table)).toBe(true);
    const final = present(decodeHearts(table.position), 'finished hand');
    expect(final.format).toBe(format);
    expect(table.actions[0]).toMatch(
      new RegExp('^pass:(white|black|red|blue):' + format + '$')
    );
    expect(heartsRules.replay(table.actions, 0)).toBe(initial);
    expect(heartsRules.replay(table.actions, table.actions.length)).toBe(
      table.position
    );
    expect(
      heartsRules.moves(table.position, table.history, table.actions).at(-1)
        ?.after
    ).toBe(table.position);
    expect(setup.restart(table.position)).toBe(initial);
    if (format === 'single') {
      expect(table.actions).toHaveLength(53);
      expect(final.plays).toHaveLength(52);
      expect(final.scores).toEqual(present(final.last, 'last deal'));
    } else {
      expect(Math.max(...final.scores)).toBeGreaterThanOrEqual(500);
      expect(final.deal).toBeGreaterThan(3);
    }
  });
}
