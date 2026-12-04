import { playGameSessionHistory } from '@libs/game-session-harness-ts/game-session-history';
import type { GameSessionLineup } from '@libs/game-session-harness-ts/game-session-lineup';
import { makeGameSessionMove } from '@libs/game-session-harness-ts/game-session-moves';
import { gameSessionView } from '@libs/game-session-harness-ts/game-session-probe';
import type { TurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import {
  playedRulesOf,
  splitCommittedProposal,
  splitDealtPosition,
} from '@libs/game-session-harness-ts/played-rules';
import {
  partition,
  refreshActorConnection,
  restoreNetwork,
} from '@libs/harness-ts/actions';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import type {
  GameSide,
  GameWinner,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { gameSides } from '@pkgs/turn-game-shared-ts/game-rules';
import { present } from '../present-value';
import {
  hostOf,
  rememberGameSession,
  setupGameSession,
  spaceLinkOf,
  turnGameOf,
} from './game-world';
import { memoStrings } from './memo-values';

const KNOWN_LINE = 'known-line';

export function isSecretChoices(proposal: string | undefined): boolean {
  return proposal !== undefined && splitCommittedProposal(proposal) !== null;
}

export type LineState = {
  readonly turn: GameSide;
  readonly lastMover: GameSide | null;
  readonly winner: GameWinner | null;
};

export function lineState(
  game: TurnHarnessGame,
  line: readonly string[],
  ply = line.length
): LineState {
  const rules = playedRulesOf(game);
  let position = rules.initial();
  let history = '';
  let state: LineState = {
    turn: present(
      gameSides(game.shared.turnGame.rules)[0],
      'gameSides(game.shared.turnGame.rules)[0]'
    ),
    lastMover: null,
    winner: null,
  };
  for (const [index, proposal] of line.slice(0, ply).entries()) {
    const played = rules.play(
      position,
      proposal,
      history,
      line.slice(0, index)
    );
    if (played === null)
      throw new Error(`${game.label}: ${proposal} is not a move here`);
    state = { turn: played.turn, lastMover: state.turn, winner: played.winner };
    position = played.position;
    history = played.history;
  }
  return state;
}

export function plyWithMover(
  game: TurnHarnessGame,
  line: readonly string[],
  side: GameSide
): number {
  for (let ply = 0; ply < line.length; ply += 1)
    if (!isSecretChoices(line[ply]) && lineState(game, line, ply).turn === side)
      return ply;
  throw new Error(`${game.label}: its known line never has ${side} to move`);
}

export function secretChoiceRounds(line: readonly string[]): readonly number[] {
  return line.flatMap((proposal, ply) =>
    isSecretChoices(proposal) ? [ply] : []
  );
}

export function secretChoiceRound(
  game: TurnHarnessGame,
  line: readonly string[],
  n: number
): number {
  const ply = secretChoiceRounds(line)[n - 1];
  if (ply === undefined)
    throw new Error(
      `${game.label}: its known line has no round ${String(n)} of secret choices`
    );
  return ply;
}

export function roundAfterMoveBy(
  game: TurnHarnessGame,
  line: readonly string[],
  side: GameSide
): number {
  const ply = secretChoiceRounds(line).find(
    (round) => round > 0 && lineState(game, line, round).lastMover === side
  );
  if (ply === undefined)
    throw new Error(
      `${game.label}: no round of secret choices on its known line opens after the ${side} side's move`
    );
  return ply;
}

export function knownLine(w: HarnessWorld): readonly string[] {
  return (
    memoStrings(w.memo.get(KNOWN_LINE)) ??
    turnGameOf(w).fixtures.firstSideVictory
  );
}

export function knownNextMove(
  w: HarnessWorld,
  ply: number
): string | undefined {
  const line = memoStrings(w.memo.get(KNOWN_LINE));
  const next = line?.[ply];
  return next === undefined || isSecretChoices(next) ? undefined : next;
}

export async function followKnownLine(
  w: HarnessWorld,
  lineup: GameSessionLineup,
  line: readonly string[],
  ply: number
): Promise<void> {
  w.memo.set(KNOWN_LINE, line);
  await setupGameSession(w, {
    ...lineup,
    ...(ply === 0 ? {} : { history: line.slice(0, ply) }),
  });
}

export async function playToLastMove(
  w: HarnessWorld,
  line: readonly string[]
): Promise<void> {
  w.memo.set(KNOWN_LINE, line);
  const host = hostOf(w);
  const game = (await w.s.read(gameSessionView, host)).current;
  if (game === null || game.moves.length !== 0)
    throw new Error('The game session is not at its start');
  const seated = await Promise.all(
    game.sides.map(async (side) => ({
      side,
      person: await personOn(w, game[side].person),
    }))
  );
  const seats: Partial<Record<GameSide, string>> = Object.fromEntries(
    seated.map(({ side, person }) => [side, person] as const)
  );
  const people = seated.map(({ person }) => person);
  const spaceId = (await spaceLinkOf(w)).split('/space/')[1] ?? '';
  for (const person of people) {
    await w.s.apply(partition, person);
    await w.s.apply(refreshActorConnection, person);
  }
  await w.s.apply(playGameSessionHistory, {
    spaceId,
    white: present(seats.white, 'the white seat'),
    black: present(seats.black, 'the black seat'),
    ...(seats.red === undefined ? {} : { red: seats.red }),
    ...(seats.blue === undefined ? {} : { blue: seats.blue }),
    moves: line.slice(0, -1),
  });
  await w.s.apply(restoreNetwork);
  for (const person of people)
    await w.s.until((s) => gameSessionView(s, person), {
      pred: (shown) =>
        shown.connected && shown.current?.moves.length === line.length - 1,
      maxMs: 30_000,
    });
  await rememberGameSession(w);
}

export async function personOn(w: HarnessWorld, id: string): Promise<string> {
  for (const person of ['alice', 'bob', 'carol', 'dave', 'eve'])
    if (
      (await w.s.read((s) => s.actors.has(person))) &&
      (await w.s.read(gameSessionView, person)).myId === id
    )
      return person;
  throw new Error(`Nobody in the scenario is ${id}`);
}

export async function playKnownLineTo(
  w: HarnessWorld,
  ply: number
): Promise<void> {
  const line = knownLine(w);
  for (let attempt = 0; attempt <= line.length; attempt += 1) {
    const game = (await w.s.read(gameSessionView, hostOf(w))).current;
    if (game === null) throw new Error('The host sees no game session');
    const at = game.moves.length;
    if (at >= ply) return;
    const mover = await personOn(w, game[game.turn].person);
    await w.s.apply(
      makeGameSessionMove,
      mover,
      turnGameOf(w).shared.id,
      present(line[at], 'line[at]')
    );
    await w.s.until((s) => gameSessionView(s, hostOf(w)), {
      pred: (shown) => (shown.current?.moves.length ?? 0) > at,
      maxMs: 10_000,
    });
  }
  throw new Error(`The known line does not reach move ${String(ply)}`);
}

export function followsKnownLine(
  w: HarnessWorld,
  line: readonly string[]
): void {
  w.memo.set(KNOWN_LINE, line);
}

export function secretChoicesOf(
  game: TurnHarnessGame,
  line: readonly string[],
  ply: number,
  side: GameSide
): readonly string[] {
  const rules = playedRulesOf(game);
  const hands = game.shared.turnGame.rules.hands;
  const commit = hands?.commit;
  if (hands === undefined || commit === undefined)
    throw new Error(`${game.label} has no secret choices`);
  const at = splitDealtPosition(rules.replay(line, ply));
  const committing = commit.sides(at.position);
  const index = committing.indexOf(side);
  if (index === -1)
    throw new Error(
      `${game.label}: the ${side} side makes no secret choice after ${String(ply)} moves`
    );
  const hand = hands.hand(at.hidden, side);
  const offered = [line[ply] ?? '', ...rules.legal(rules.replay(line, ply))]
    .map((proposal) => splitCommittedProposal(proposal)?.[index])
    .flatMap((own) => {
      if (own === undefined) return [];
      const acceptance = commit.accept(at.position, side, hand, own);
      return 'commitment' in acceptance ? [acceptance.commitment] : [];
    });
  return [...new Set(offered)];
}
