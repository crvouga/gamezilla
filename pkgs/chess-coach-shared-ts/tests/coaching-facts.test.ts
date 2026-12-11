import { describe, expect, test } from 'bun:test';
import { planFor } from '@pkgs/chess-coach-shared-ts/game-plan';
import { faultsOf, meritsOf } from '@pkgs/chess-coach-shared-ts/move-facts';
import { threatTo } from '@pkgs/chess-coach-shared-ts/threats';
import { Chess } from 'chess.js';

function merits(before: string, uci: string): readonly string[] {
  return meritsOf({ before, uci }).map((fact) => fact.kind);
}

function slip(pgn: string, uci: string): readonly string[] {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const before = chess.fen();
  chess.move(uci);
  return faultsOf({
    before,
    after: chess.fen(),
    uci,
    best: '',
    reply: '',
    mateBefore: null,
    mateAfter: null,
  }).map((fact) => fact.kind);
}

describe('what a move does', () => {
  test('a pawn forking two pieces is a fork, a capturable one is not', () => {
    const safe = '4k3/8/2n1n3/8/3P4/8/8/4K3 w - - 0 1';
    expect(merits(safe, 'd4d5')).toContain('forks');
    const taken = '4k3/8/2n1n3/8/3P4/8/6b1/4K3 w - - 0 1';
    expect(merits(taken, 'd4d5')).not.toContain('forks');
  });

  test('a piece in front of its king is pinned, once', () => {
    const open = '4k3/8/2n5/8/8/8/4B3/4K3 w - - 0 1';
    expect(merits(open, 'e2b5')).toContain('pins');
    const already = '4k3/8/2n5/1B6/8/8/8/4K3 w - - 0 1';
    expect(merits(already, 'b5a4')).not.toContain('pins');
  });

  test('a king with a rook behind it is skewered, if the checker is safe', () => {
    const lined = '4r3/8/8/4k3/8/8/8/R5K1 w - - 0 1';
    expect(merits(lined, 'a1e1')).toContain('skewers');
    const taken = '4r3/8/8/4k3/8/2b5/8/R5K1 w - - 0 1';
    expect(merits(taken, 'a1e1')).not.toContain('skewers');
  });

  test('a check from behind the piece that moved is discovered', () => {
    const lined = '4k3/8/8/8/8/8/4N3/K3R3 w - - 0 1';
    expect(merits(lined, 'e2c3')).toContain('discovers check');
    const both = '4k3/8/8/8/4N3/8/8/K3R3 w - - 0 1';
    expect(merits(both, 'e4f6')).toContain('double check');
  });

  test('a rook reaching the open file or the seventh rank', () => {
    expect(
      merits('6k1/ppp2ppp/8/8/8/8/PPP2PPP/R5K1 w - - 0 1', 'a1d1')
    ).toContain('open file');
    expect(
      merits('6k1/ppp2ppp/8/8/8/8/PPP2PPP/3R2K1 w - - 0 1', 'd1d7')
    ).toContain('seventh rank');
  });

  test('a pawn past every pawn that could stop it', () => {
    expect(merits('4k3/8/3p4/4P3/8/8/8/4K3 w - - 0 1', 'e5d6')).toContain(
      'passed pawn'
    );
  });

  test('a knight no pawn can chase', () => {
    expect(merits('4k3/pp3ppp/8/8/4P3/2N5/8/4K3 w - - 0 1', 'c3d5')).toContain(
      'outpost'
    );
    expect(merits('4k3/2p5/8/8/4P3/2N5/8/4K3 w - - 0 1', 'c3d5')).not.toContain(
      'outpost'
    );
  });
});

describe('why a weak move was weak', () => {
  test('the queen out before anything else', () => {
    expect(slip('1. e4 e5', 'd1h5')).toContain('early queen');
  });
  test('the same knight twice while others wait', () => {
    expect(slip('1. e4 e5 2. Nf3 d6', 'f3g5')).toContain('moves again');
  });
  test('the right to castle given up for nothing', () => {
    expect(slip('1. e4 e5', 'e1e2')).toContain('gives up castling');
  });
});

describe('what a player stands to lose', () => {
  test('a mate in one comes before any piece', () => {
    expect(threatTo('6k1/8/8/8/8/8/5PPP/r5K1 w - - 0 1')).toBeNull();
    expect(threatTo('4r1k1/8/8/8/8/8/N4PPP/6K1 w - - 0 1')?.kind).toBe('mate');
  });
  test('the costliest piece, loose or attacked by a lesser one', () => {
    expect(threatTo('4k3/8/8/8/3r4/8/8/K2N4 w - - 0 1')).toMatchObject({
      kind: 'loose',
      piece: 'n',
      square: 'd1',
      by: 'r',
    });
    expect(threatTo('4k3/8/1p6/2p5/3Q4/2P5/8/4K3 w - - 0 1')).toMatchObject({
      kind: 'outgunned',
      piece: 'q',
      by: 'p',
    });
  });
  test('nothing, when the attacker can simply be taken', () => {
    expect(threatTo('4k3/8/8/2p5/3Q4/2P5/8/4K3 w - - 0 1')).toBeNull();
  });
  test('nothing, when all is defended or the king must answer first', () => {
    expect(threatTo(new Chess().fen())).toBeNull();
    expect(threatTo('4k3/8/8/8/8/8/4r3/4K2R w - - 0 1')).toBeNull();
  });
});

describe('what to aim for', () => {
  const after = (pgn: string): string => {
    const chess = new Chess();
    chess.loadPgn(pgn);
    return chess.fen();
  };
  test('follows the game: development, castling, then the board', () => {
    expect(planFor(after('1. e4'), 'b').kind).toBe('develop');
    const ready = after(
      '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Nc3 Nf6 5. d3 d6 6. Be3 Be6'
    );
    expect(planFor(ready, 'w').kind).toBe('castle');
  });
  test('an endgame is about passed pawns and the king', () => {
    const passer = '4k3/8/8/3P4/8/8/7p/4K3 b - - 0 40';
    expect(planFor(passer, 'b')).toEqual({
      kind: 'stop passed pawn',
      square: 'd5',
    });
    expect(planFor('4k3/p7/8/8/8/8/P7/4K3 w - - 0 40', 'w').kind).toBe(
      'king walk'
    );
    expect(planFor('4k3/8/8/8/8/8/8/R3K3 w - - 0 40', 'w').kind).toBe(
      'mate lone king'
    );
  });
  test('a clear lead is simplified, a clear deficit fought', () => {
    const ahead = 'r3k2r/pppq1ppp/2n2n2/8/8/2N2N2/PPPQ1PPP/R1B2RK1 w kq - 0 15';
    expect(planFor(ahead, 'w').kind).toBe('simplify');
    expect(planFor(ahead, 'b').kind).toBe('resist');
  });
});
