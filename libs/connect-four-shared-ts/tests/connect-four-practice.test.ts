import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type ConnectFour,
  decodeConnectFour,
  dropDisc,
  legalColumns,
  winningDrops,
} from '../src/connect-four';
import { forceWin, practiceStart } from '../src/connect-four-practice';

const from = (moves: string) => decodeConnectFour('c4:1:' + moves);
const draw = '611523561222603364514146102042630440033555';

function children(game: ConnectFour) {
  return legalColumns(game).map((c) =>
    present(dropDisc(game, c), 'legal move')
  );
}
const won = (game: ConnectFour) => game.result === 1 || game.result === 2;
function oneMoreTurn(finish: (g: ConnectFour) => boolean) {
  return (attack: ConnectFour) =>
    won(attack) ||
    (!attack.result &&
      children(attack).every(
        (reply) => !reply.result && children(reply).some(finish)
      ));
}
const withinTwo = oneMoreTurn(won);
const withinThree = oneMoreTurn(withinTwo);
test.each([
  ['43355632', 2, 4],
  ['634521130116035624', 2, 3],
  ['02206145153155231465', 2, 4],
  ['032423611446', 3, 2],
  ['653024404551620112', 3, 3],
] as const)(
  'only one opening forces the shortest win from %s',
  (setup, limit, column) => {
    const game = from(setup);
    const solutions = (n: number) =>
      children(game)
        .filter(n === 1 ? won : n === 2 ? withinTwo : withinThree)
        .map((child) => child.moves.at(-1));
    expect(solutions(limit - 1)).toEqual([]);
    expect(solutions(limit)).toEqual([column]);
    expect(legalColumns(game).filter((c) => forceWin(game, c, limit))).toEqual([
      column,
    ]);
  }
);
test('full columns, a final draw, an opponent win and moves after a win cannot solve a challenge', () => {
  expect(forceWin(from('000000'), 0, 3)).toBeNull();
  expect(forceWin(from(draw.slice(0, -1)), 5, 3)).toBeNull();
  expect(forceWin(from('06162'), 5, 2)).toBeNull();
  const win = from('0616253');
  expect(forceWin(from('061625'), 3, 1)).toEqual(win);
  expect(forceWin(win, 0, 3)).toBeNull();
  expect(winningDrops(win)).toEqual([]);
});
test('practice rewinds the last avoidable loss or missed win and keeps unfinished positions intact', () => {
  const selected = from('0616');
  expect(practiceStart(selected)).toBe(selected);
  expect(practiceStart(from('0616253'))).toEqual(from('06162'));
  expect(practiceStart(from('06162646'))).toEqual(from('061626'));
  const finished = from(draw);
  expect(finished.result).toBe(3);
  const retry = practiceStart(finished);
  expect(retry.result).toBe(0);
  expect(finished.moves.slice(0, retry.moves.length)).toEqual([...retry.moves]);
});
test('threats match playing the legal drops for either side throughout a full rack', () => {
  for (let i = 0; i < draw.length; i++) {
    const game = from(draw.slice(0, i));
    for (const turn of [1, 2] as const) {
      expect(winningDrops(game, turn)).toEqual(
        children({ ...game, turn })
          .filter((g) => g.result === turn)
          .map((g) => present(g.moves.at(-1), 'last drop'))
      );
    }
  }
});
