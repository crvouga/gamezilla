import { expect, test } from 'bun:test';
import { chooseBattleshipShot } from '@libs/battleship-shared-ts/battleship-bot';
import { battleshipGameShared } from '@libs/battleship-shared-ts/battleship-game';
import {
  decodeBattleshipPosition,
  encodeBattleshipPosition,
  parseRound,
} from '@libs/battleship-shared-ts/battleship-position';
import {
  resolveBattleshipShot,
  battleshipRules as rules,
} from '@libs/battleship-shared-ts/battleship-rules';
import { rematchGameSession } from '@libs/game-session-shared-ts/game-session-configuration';
import { configuredGameSession } from '@libs/game-session-shared-ts/game-session-options';
import { playGameSessionMove } from '@libs/game-session-shared-ts/game-session-play';
import {
  assertGameSessionPosition,
  gameSessionPositionAt,
} from '@libs/game-session-shared-ts/game-session-position';
import { newGameSession } from '@libs/game-session-shared-ts/game-session-state';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  createTurnGames,
  rulesChooseTurn,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { seededFleets } from './battleship-oracle';

const fleets = {
  white:
    'fleet:carrier@a1h;battleship@a3h;cruiser@a5h;submarine@a7h;destroyer@a9h',
  black:
    'fleet:carrier@f2h;battleship@f4h;cruiser@f6h;submarine@f8h;destroyer@f10h',
};
const combo = encodeBattleshipPosition([], 'combo');
const config = present(rules.configuration, 'options');
const catalog = createTurnGames([battleshipGameShared.registration]);
function fire(position: string, cell: string) {
  const action = present(
    resolveBattleshipShot(position, cell, fleets),
    'legal selection'
  );
  return present(rules.play(position, action, '', []), 'round');
}
test('host choices compose in either order and restart without changing classic saves', () => {
  expect(config.apply('bs:1:', 'powers-off')).toBe('bs:1:');
  expect(config.apply('bs:1:', 'arbitrary')).toBeNull();
  expect(config.apply('bs:1:a1:miss', 'streak')).toBeNull();
  expect(config.apply('bs:2:streak:', 'powers-on')).toBe(combo);
  expect(config.apply('bs:2:arcade:', 'streak')).toBe(combo);
  expect(config.apply(combo, 'alternate')).toBe('bs:2:arcade:');
  expect(config.apply(combo, 'powers-off')).toBe('bs:2:streak:');
  expect(rulesChooseTurn(rules, rules.initial())).toBe(false);
  expect(rulesChooseTurn(rules, combo)).toBe(true);
  expect(config.restart(fire(combo, 'pulse/g6').position)).toBe(combo);
  expect(resolveBattleshipShot(rules.initial(), 'pulse/g6', fleets)).toBeNull();
  expect(resolveBattleshipShot('bs:2:streak:', 'row/g6', fleets)).toBeNull();
});
test('one move per round, including mixed outcomes, with independent inventories', () => {
  const opening = encodeBattleshipPosition([], 'arcade');
  const a = fire(opening, 'pulse/g6');
  expect(a.turn).toBe('black');
  expect(
    decodeBattleshipPosition(a.position).shots.white.map((s) => s.outcome)
  ).toEqual(['hit', 'hit', 'sunk', 'miss', 'miss']);
  const b = fire(a.position, 'pulse/a1');
  expect(b.turn).toBe('white');
  const state = decodeBattleshipPosition(b.position);
  expect(state.shots.black.map((s) => s.cell)).toEqual(['a1', 'b1', 'a2']);
  expect(state.spent).toEqual({ white: ['pulse'], black: ['pulse'] });
  expect(rules.legal(b.position)).not.toContain('pulse/d3');
  expect(resolveBattleshipShot(b.position, 'pulse/d3', fleets)).toBeNull();
  expect(resolveBattleshipShot(b.position, 'row/g6', fleets)).toBeNull();
  expect(resolveBattleshipShot(b.position, 'row/i6', fleets)).toBe(
    'arcade/row/i6:miss+j6:miss'
  );
  expect(rules.replay(state.actions, 0)).toBe(opening);
  expect(rules.replay(state.actions, 1)).toBe(a.position);
  expect(rules.moves(b.position, '', []).map((m) => m.before)).toEqual([
    opening,
    a.position,
  ]);
});
test('a hit or sink continues a streak, a miss changes sides and a final sink stops immediately', () => {
  let position = combo;
  for (const cell of [
    'row/g2',
    'i2',
    'j2',
    'f4',
    'g4',
    'h4',
    'i4',
    'f6',
    'g6',
    'h6',
    'f8',
    'g8',
    'h8',
    'f10',
  ]) {
    const next = fire(position, cell);
    expect(next.turn).toBe('white');
    expect(next.winner).toBeNull();
    position = next.position;
  }
  const won = fire(position, 'pulse/g10');
  expect(won.winner).toBe('white');
  expect(won.history.endsWith('combo/pulse/g10:sunk:destroyer')).toBe(true);
  expect(rules.legal(won.position)).toEqual([]);
  expect(resolveBattleshipShot(won.position, 'a1', fleets)).toBeNull();
  expect(
    rules.play(position, 'combo/pulse/g10:sunk:destroyer+h10:miss', '', [])
  ).toBeNull();
  expect(fire(combo, 'pulse/g6').turn).toBe('white');
  expect(fire(combo, 'column/j8').turn).toBe('black');
  const hit = fire('bs:2:streak:', 'f10');
  expect(hit.turn).toBe('white');
  const sink = fire(hit.position, 'g10');
  expect(sink.turn).toBe('white');
  expect(fire(sink.position, 'a1').turn).toBe('black');
});
test('rejects altered mode, outcome injection, missing, reordered, repeated and extra cells', () => {
  for (const action of [
    'classic/single/a1:hit',
    'a1:miss',
    'arcade/single/a1:hit',
    'combo/row/a1:hit',
    'combo/column/a1:hit+b1:hit',
    'combo/single/a1:miss+a2:miss',
    'combo/row/a1:miss+a1:miss',
    'combo/pulse/a1:miss+a2:miss+b1:miss',
    'combo/single/a1:sunk:carrier',
  ]) {
    expect(rules.play(combo, action, '', [])).toBeNull();
    expect(rules.recognizes(combo + action)).toBe(false);
  }
  expect(rules.recognizes(combo + ',combo/single/a1:miss')).toBe(false);
  for (const proposal of [
    'a1:hit',
    'row/a1/extra',
    'combo/single/a1:miss',
    'pulse/z1',
    'single/a1',
  ]) {
    expect(resolveBattleshipShot(combo, proposal, fleets)).toBeNull();
  }
});
test('two seated players retain configured rules, turns and public replay across serialization and rematch', () => {
  let game = newGameSession({
    id: 'rounds',
    creator: 'alice',
    position: rules.initial(),
  });
  game.black = { kind: 'person', person: 'bob' };
  for (const choice of ['powers-on', 'streak']) {
    game = configuredGameSession(
      game,
      { operation: 'rules', choice, gameId: game.id, revision: game.revision },
      'alice',
      catalog
    ).game;
  }
  game.status = 'active';
  game.startedAt = 1;
  game.turnStartedAt = 1;
  const positions = [game.fen];
  expect(game.fen).toBe(combo);
  expect(gameSessionPositionAt(game, 0, catalog)).toBe(combo);
  for (const proposal of ['row/g2', 'j9', 'row/b1', 'i10', 'pulse/g6']) {
    const action = present(
      resolveBattleshipShot(game.fen, proposal, fleets),
      'public action'
    );
    game = present(playGameSessionMove(game, action, 10, catalog), 'session');
    positions.push(game.fen);
  }
  expect(game.turn).toBe('white');
  expect(JSON.stringify(game)).not.toContain('fleet:');
  expect(game.moves[0]?.uci).toBe('combo/row/g2:hit+f2:hit+h2:hit');
  const fresh = createTurnGames([
    { ...battleshipGameShared.registration, rules: { ...rules } },
  ]);
  const loaded = structuredClone(game);
  assertGameSessionPosition(loaded, fresh);
  for (const [ply, position] of positions.entries())
    expect(gameSessionPositionAt(loaded, ply, fresh)).toBe(position);
  expect(() =>
    assertGameSessionPosition({ ...loaded, moves: [] }, fresh)
  ).toThrow();
  expect(rematchGameSession(game, 'next', ['alice', 'bob'], catalog).fen).toBe(
    combo
  );
});
test('bots use limited rounds from public information and complete a replayable game', () => {
  const hidden = seededFleets('arcade');
  let position = combo;
  for (let i = 0; i < 200; i++) {
    const proposal = chooseBattleshipShot(position, 'medium', () => 0.43);
    if (proposal === null) break;
    expect(rules.legal(position)).toContain(proposal);
    const action = present(
      resolveBattleshipShot(position, proposal, hidden),
      'move'
    );
    expect(parseRound(action)).not.toBeNull();
    position = present(
      rules.play(position, action, '', []),
      'applied'
    ).position;
  }
  const state = decodeBattleshipPosition(position);
  expect(state.winner).not.toBeNull();
  expect(state.spent?.white).toHaveLength(3);
  expect(state.spent?.black).toHaveLength(3);
  expect(rules.replay(state.actions, state.actions.length)).toBe(position);
});
