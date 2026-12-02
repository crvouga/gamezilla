import { expect } from 'bun:test';
import { isDeepStrictEqual } from 'node:util';
import { MultiplayerGameRepository } from '@libs/game-matchmaking-shared-ts/game-repository';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { playerIdOf } from '@libs/harness-ts/identity';
import type { OpenHarness } from '@libs/harness-ts/open-harness';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { readCurrent } from '@pkgs/matchmaking-sql-shared-ts/search-read';
import {
  type BoardPair,
  describeBoardAgreement,
} from './multiplayer-board-agreement';
import {
  multiplayerCommandReply,
  sendMultiplayerCommand,
} from './multiplayer-commands';
import {
  awaitGameGroup,
  awaitGameMatch,
  givenOpponentSearch,
} from './multiplayer-fixtures';
import { multiplayerGameCaughtUp, multiplayerView } from './multiplayer-reads';
import { present } from './present-value';

export type ReadyPeople = (
  w: HarnessWorld,
  people: readonly string[]
) => Promise<void>;

export type Pairing = {
  readonly people: ReadyPeople;
  readonly first: string;
  readonly second: string;
  readonly timeControl: string;
};

export function inMatchedGame(w: HarnessWorld): boolean {
  return w.memo.has('multiplayer:game');
}

async function searchHeld(s: ProductHarness, actor: string): Promise<boolean> {
  const owner = await playerIdOf(s, actor);
  if (owner === null) return false;
  const current = await readCurrent(
    s.harness.serverSql.sqlClient,
    owner,
    s.harness.clock.now()
  );
  return current?.result?.status === 'waiting';
}

export async function gameForPairedSearch(s: ProductHarness, actor: string) {
  const db = s.harness.serverSql.sqlClient;
  const owner = await playerIdOf(s, actor);
  if (owner === null) throw new Error(`${actor} has no player identity`);
  const search = await readCurrent(db, owner, s.harness.clock.now());
  if (search?.result?.status !== 'matched')
    throw new Error(`${actor}'s current search has not been paired`);
  return new MultiplayerGameRepository(db).owned(search.result.matchId, owner);
}

export async function searchFor(
  w: HarnessWorld,
  actor: string,
  timeControl: string
) {
  await w.s.apply(givenOpponentSearch, actor, timeControl);
  w.memo.set(`multiplayer:searching:${actor}`, timeControl);
  await w.s.until(
    async (s) =>
      !(await searchHeld(s, actor)) ||
      (await multiplayerView(s, actor)).search !== null
  );
  const search = (await w.s.read(multiplayerView, actor)).search;
  if (search !== null) w.memo.set('multiplayer:original-search', search);
}

export async function pairMatchedGame(w: HarnessWorld, pairing: Pairing) {
  const { first, second, timeControl } = pairing;
  await pairing.people(w, [first, second]);
  await w.s.apply(givenOpponentSearch, first, timeControl);
  await w.s.advanceTime(1);
  await w.s.apply(givenOpponentSearch, second, timeControl);
  await w.s.apply(awaitGameMatch, first, second, true);
  await w.s.until((s) => multiplayerGameCaughtUp(s, first));
  await sameBoards(w, first, second);
  const game = present(
    (await w.s.read(multiplayerView, first)).game,
    '(await w.s.read(multiplayerView, first)).game'
  );
  expect(game.white_id).toBe(await ownerOf(w, first));
  w.memo.set('multiplayer:game', game);
  w.memo.set('multiplayer:pair', [first, second]);
  return game;
}

export async function groupMatchedGame(
  w: HarnessWorld,
  input: {
    readonly people: ReadyPeople;
    readonly participants: readonly string[];
    readonly timeControl: string;
  }
) {
  await input.people(w, input.participants);
  for (const person of input.participants) {
    await w.s.apply(givenOpponentSearch, person, input.timeControl);
    await w.s.advanceTime(1);
  }
  await w.s.apply(awaitGameGroup, input.participants);
  await w.s.until((s) =>
    multiplayerGameCaughtUp(
      s,
      present(input.participants[0], 'input.participants[0]')
    )
  );
  const game = await groupBoards(w, input.participants);
  w.memo.set('multiplayer:game', game);
  w.memo.set('multiplayer:pair', input.participants.slice(0, 2));
  w.memo.set('multiplayer:group', input.participants);
  return game;
}

export async function groupBoards(
  w: HarnessWorld,
  participants: readonly string[],
  predicate: (game: MultiplayerGame) => boolean = () => true
): Promise<MultiplayerGame> {
  await w.s.until(async (s) => {
    const games = await Promise.all(
      participants.map(
        async (person) => (await multiplayerView(s, person)).game
      )
    );
    const first = games[0];
    return (
      first != null &&
      predicate(first) &&
      games.every((game) => JSON.stringify(game) === JSON.stringify(first))
    );
  });
  return matchedGameOf(w, participants[0]);
}

function isMultiplayerGame(value: unknown): value is MultiplayerGame {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'white_id' in value &&
    typeof value.white_id === 'string' &&
    'black_id' in value &&
    typeof value.black_id === 'string' &&
    'fen' in value &&
    typeof value.fen === 'string'
  );
}

function memoGame(
  w: Pick<HarnessWorld, 'memo'>,
  key: string
): MultiplayerGame | undefined {
  const value: unknown = w.memo.get(key);
  return isMultiplayerGame(value) ? value : undefined;
}

function pairFrom(value: unknown): readonly [string, string] | undefined {
  const people: unknown[] = Array.isArray(value) ? value : [];
  const [first, second] = people;
  return typeof first === 'string' && typeof second === 'string'
    ? [first, second]
    : undefined;
}

export function pairOf(w: HarnessWorld): readonly [string, string] {
  return pairFrom(w.memo.get('multiplayer:pair')) ?? ['alice', 'bob'];
}

export function opponentOf(w: HarnessWorld, actor: string): string {
  const [first, second] = pairOf(w);
  return actor === first ? second : first;
}

export async function heldMatchedGame(s: ProductHarness, actor: string) {
  return (await multiplayerView(s, actor)).game;
}

export async function matchedGameOf(w: HarnessWorld, actor = 'alice') {
  const game = (await w.s.read(multiplayerView, actor)).game;
  if (game === null) throw new Error(`${actor} has no matched game`);
  return game;
}

export function viewerOf(
  w: Pick<HarnessWorld, 'memo'>,
  person: string
): string {
  const viewer: unknown = w.memo.get(`multiplayer:viewer:${person}`);
  return typeof viewer === 'string' ? viewer : person;
}

export type BoardsWorld = Pick<HarnessWorld, 'memo'> & {
  readonly s: Pick<OpenHarness, 'read' | 'until'>;
};

export async function sameBoards(
  w: BoardsWorld,
  person = 'alice',
  otherPerson = 'bob',
  predicate: (game: MultiplayerGame) => boolean = () => true
) {
  const first = viewerOf(w, person);
  const second = viewerOf(w, otherPerson);
  let last: BoardPair | undefined;
  const boards = await w.s
    .until(
      async (s): Promise<BoardPair> => [
        (await multiplayerView(s, first)).game,
        (await multiplayerView(s, second)).game,
      ],
      {
        pred: (pair) => {
          last = pair;
          const [a, b] = pair;
          return (
            a !== null && b !== null && isDeepStrictEqual(a, b) && predicate(a)
          );
        },
      }
    )
    .catch(async (cause: unknown) => {
      if (last === undefined || !(cause instanceof Error)) throw cause;
      const id =
        memoGame(w, 'multiplayer:game')?.id ?? last[0]?.id ?? last[1]?.id;
      const pair = last;
      const details = await w.s.read((s) =>
        describeBoardAgreement(s, [first, second], pair, id)
      );
      throw new Error(`${cause.message}\n${details}`, { cause });
    });
  expect(boards[1]).toEqual(boards[0]);
  return present(boards[0], 'boards[0]');
}

export function bothBoards(
  w: HarnessWorld,
  predicate: (game: MultiplayerGame) => boolean = () => true
) {
  const [first, second] = pairOf(w);
  return sameBoards(w, first, second, predicate);
}

export async function command(
  w: HarnessWorld,
  actor: string,
  name: string,
  args: Record<string, unknown>
) {
  const sequence = Number(w.memo.get('multiplayer:command-sequence') ?? 0) + 1;
  w.memo.set('multiplayer:command-sequence', sequence);
  await w.s.apply(sendMultiplayerCommand, actor, {
    name,
    args: {
      requestId: `request-${String(sequence)}`,
      ...args,
    },
  });
  return present(
    await w.s.read(multiplayerCommandReply, actor),
    '(await w.s.read(multiplayerCommandReply, actor))'
  );
}

export async function gameCommand(
  w: HarnessWorld,
  actor: string,
  name: string
) {
  const game = await matchedGameOf(w, actor);
  return command(w, actor, name, { gameId: game.id });
}

export async function move(
  w: HarnessWorld,
  actor: string,
  uci: string,
  revision?: number
) {
  const game = await matchedGameOf(w, actor);
  rememberBoardBeforeMove(w, game);
  const at = revision ?? game.revision;
  return command(w, actor, 'playMultiplayerMove', {
    gameId: game.id,
    revision: at,
    uci,
    requestId: `move-${game.id}-${actor}-${String(at)}-${uci}`,
  });
}

export function rememberBoardBeforeMove(
  w: HarnessWorld,
  game: MultiplayerGame
): void {
  w.memo.set('multiplayer:board-before-move', game);
}

export function boardBeforeMove(w: HarnessWorld): MultiplayerGame | null {
  return memoGame(w, 'multiplayer:board-before-move') ?? null;
}

export async function acceptedMoves(w: HarnessWorld, moves: readonly string[]) {
  const [first, second] = pairOf(w);
  const start = (await matchedGameOf(w, first)).revision;
  for (let n = 0; n < moves.length; n++) {
    const reply = await move(
      w,
      (start + n) % 2 === 0 ? first : second,
      present(moves[n], 'moves[n]')
    );
    expect(reply.result.ok).toBe(true);
    await sameBoards(
      w,
      first,
      second,
      (game) => game.revision === start + n + 1
    );
  }
}

export async function resignation(w: HarnessWorld, actor: string) {
  const game = await matchedGameOf(w, actor);
  return command(w, actor, 'resignMultiplayer', {
    gameId: game.id,
    requestId: `resign-${actor}-${game.id}`,
  });
}

export async function resignedBySecond(w: HarnessWorld) {
  const [first, second] = pairOf(w);
  expect((await resignation(w, second)).result.ok).toBe(true);
  return sameBoards(w, first, second, (g) => g.outcome !== 'ongoing');
}

export async function abortedByFirst(w: HarnessWorld) {
  const [first, second] = pairOf(w);
  expect((await gameCommand(w, first, 'abortMultiplayer')).result.ok).toBe(
    true
  );
  return sameBoards(w, first, second, (g) => g.outcome === 'aborted');
}

export async function drawnByAgreement(w: HarnessWorld) {
  const [first, second] = pairOf(w);
  expect((await gameCommand(w, first, 'offerMultiplayerDraw')).result.ok).toBe(
    true
  );
  expect(
    (await gameCommand(w, second, 'acceptMultiplayerDraw')).result.ok
  ).toBe(true);
  return sameBoards(w, first, second, (g) => g.outcome === 'draw');
}

export async function refusal(w: HarnessWorld, actor: string, code: string) {
  const reply = present(
    await w.s.read(multiplayerCommandReply, actor),
    '(await w.s.read(multiplayerCommandReply, actor))'
  );
  expect(reply.result.ok).toBe(false);
  if (!reply.result.ok)
    expect(reply.result.failures[0]).toMatchObject({ code });
}

export async function winner(w: HarnessWorld, actor: string, reason?: string) {
  const owner = await w.s.read(playerIdOf, actor);
  const game = await bothBoards(w, (g) => g.outcome !== 'ongoing');
  expect(game.outcome).toBe(game.white_id === owner ? 'white' : 'black');
  if (reason !== undefined) expect(game.reason).toBe(reason);
}

export async function ownerOf(w: HarnessWorld, actor: string) {
  const owner = await w.s.read(playerIdOf, actor);
  if (owner === null) throw new Error(`${actor} has no identity`);
  return owner;
}
