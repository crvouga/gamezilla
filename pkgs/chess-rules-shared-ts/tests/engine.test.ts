import { expect, test } from 'bun:test';
import { moveUci } from '@pkgs/chess-rules-shared-ts/engine-move-code';
import { engineLegalMoves } from '@pkgs/chess-rules-shared-ts/engine-moves';
import { EnginePosition } from '@pkgs/chess-rules-shared-ts/engine-position';
import {
  EngineSearch,
  mateDistance,
} from '@pkgs/chess-rules-shared-ts/engine-search';

function countGames(fen: string, depth: number): number {
  const position = new EnginePosition(fen);
  const lines = [engineLegalMoves(position)];
  let games = 0;
  for (let step = 0; step < 10_000_000; step++) {
    const move = lines.at(-1)?.pop();
    if (move === undefined) {
      lines.pop();
      if (lines.length === 0) return games;
      position.unmake();
    } else if (lines.length === depth) games += 1;
    else {
      position.make(move);
      lines.push(engineLegalMoves(position));
    }
  }
  throw new Error('the walk did not finish');
}

test.each([
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 3, 8902],
  [
    'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    3,
    97_862,
  ],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4, 43_238],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3, 9467],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62_379],
])('%s has %d-move games: the published count', (fen, depth, games) => {
  expect(countGames(fen, depth)).toBe(games);
});

test.each([
  ['6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d8', 1],
  [
    'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    'h5f7',
    1,
  ],
  ['2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1', 'g3g6', 2],
])('in %s the engine finds the mate %s', (fen, uci, moves) => {
  const search = new EngineSearch(fen);
  const run = search.best({ depth: 12, nodes: 60_000, without: 0 });
  expect(run).not.toBeNull();
  expect(moveUci(run?.move ?? 0)).toBe(uci);
  expect(mateDistance(run?.score ?? 0)).toBe(moves);
});

test('running out of budget part-way leaves the position as it was found', () => {
  const search = new EngineSearch(
    'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'
  );
  const { high, low } = search.position;
  search.best({ depth: 20, nodes: 3000, without: 0 });
  expect([search.position.high, search.position.low]).toEqual([high, low]);
  expect(search.position.depth).toBe(0);
});
