import {
  changeAvailabilities,
  lockOwners,
} from '@pkgs/matchmaking-sql-shared-ts/owner-repository';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join, raw } from '@pkgs/sql-root-shared-ts/sql';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { MultiplayerGame } from './game-state';
import { MULTIPLAYER_GAME_COLUMNS } from './game-state';
import { stopMultiplayerClock } from './multiplayer-clock';
import { scheduleMultiplayerDeadline } from './multiplayer-deadline';
import { scheduleMultiplayerNotices } from './multiplayer-notices';
import { multiplayerPeople } from './multiplayer-roster';
import { publishMatchGame } from './publish-match-game';
import { rateFinishedGame } from './rate-finished-game';
import { recordGameTransition } from './telemetry';

const COLUMNS = raw(MULTIPLAYER_GAME_COLUMNS.join(', '));

export type MultiplayerOwnerFacts = {
  readonly unfinished: number;
  readonly colourBalance: number;
};

function endsGame(before: MultiplayerGame, after: MultiplayerGame): boolean {
  return before.outcome === 'ongoing' && after.outcome !== 'ongoing';
}

function updateGameRow(game: MultiplayerGame, nowMs: number) {
  return sql`UPDATE chess_multiplayer_games SET fen = ${game.fen}, pgn = ${game.pgn},
      revision = ${game.revision}, turn = ${game.turn}, outcome = ${game.outcome}, reason = ${game.reason},
      white_ms = ${game.white_ms}, black_ms = ${game.black_ms}, clock_at_ms = ${game.clock_at_ms}, paused_at_ms = ${game.paused_at_ms},
      draw_offer_by = ${game.draw_offer_by}, rematch_offer_by = ${game.rematch_offer_by},
      white_rating_diff = ${game.white_rating_diff}, black_rating_diff = ${game.black_rating_diff},
      red_ms = ${game.red_ms ?? null}, blue_ms = ${game.blue_ms ?? null},
      red_rating_diff = ${game.red_rating_diff ?? null}, blue_rating_diff = ${game.blue_rating_diff ?? null},
      draw_votes = ${game.draw_votes ?? null}, rematch_votes = ${game.rematch_votes ?? null},
      setup_ready = ${game.setup_ready}, updated_at = ${new Date(nowMs).toISOString()} WHERE id = ${game.id}`;
}

function pairColourBalance(
  row: Pick<MultiplayerGame, 'white_id' | 'black_id'>,
  ownerId: string
): number {
  return row.white_id === ownerId ? 1 : row.black_id === ownerId ? -1 : 0;
}

export function begunGamesSql(ownerId: string) {
  return sql<{
    created_at: unknown;
  }>`SELECT created_at FROM chess_multiplayer_games
    WHERE (white_id = ${ownerId} OR black_id = ${ownerId} OR red_id = ${ownerId} OR blue_id = ${ownerId})
      AND outcome <> ${'aborted'} AND deleted_at IS NULL`;
}

export class MultiplayerGameRepository {
  constructor(private readonly tx: SqlTx) {}

  async unfinishedCount(ownerId: string): Promise<number> {
    const rows = await this.tx.query(sql<{
      id: string;
    }>`SELECT id FROM chess_multiplayer_games
      WHERE (white_id = ${ownerId} OR black_id = ${ownerId} OR red_id = ${ownerId} OR blue_id = ${ownerId}) AND outcome = 'ongoing' AND deleted_at IS NULL`);
    return rows.length;
  }

  async begunAt(ownerId: string): Promise<readonly unknown[]> {
    const rows = await this.tx.query(begunGamesSql(ownerId));
    return rows.map((row) => row.created_at);
  }

  async matchmakingFacts(
    ownerIds: readonly string[]
  ): Promise<ReadonlyMap<string, MultiplayerOwnerFacts>> {
    const facts = new Map(
      ownerIds.map((id) => [id, { unfinished: 0, colourBalance: 0 }])
    );
    if (facts.size === 0) return facts;
    const owners = [...facts.keys()];
    const rows = await this.tx.query(sql<{
      white_id: string;
      black_id: string;
      red_id: string | null;
      blue_id: string | null;
      outcome: string;
    }>`
      SELECT white_id, black_id, red_id, blue_id, outcome FROM chess_multiplayer_games
      WHERE (white_id IN (${join(owners)}) OR black_id IN (${join(owners)})
        OR red_id IN (${join(owners)}) OR blue_id IN (${join(owners)})) AND deleted_at IS NULL`);
    for (const row of rows) {
      for (const [ownerId, fact] of facts) {
        if (
          ![row.white_id, row.black_id, row.red_id, row.blue_id].includes(
            ownerId
          )
        )
          continue;
        if (row.outcome === 'ongoing') fact.unfinished += 1;
        if (['white', 'black', 'draw'].includes(row.outcome))
          fact.colourBalance += pairColourBalance(row, ownerId);
      }
    }
    return facts;
  }

  async owned(
    gameId: string,
    ownerId: string,
    lockAt?: number
  ): Promise<MultiplayerGame> {
    let game = await this.readOwned(gameId, ownerId);
    if (lockAt !== undefined) {
      await lockOwners(
        this.tx,
        multiplayerPeople(game),
        new Date(lockAt).toISOString()
      );
      game = await this.readOwned(gameId, ownerId);
    }
    return game;
  }

  async byId(gameId: string): Promise<MultiplayerGame | null> {
    const rows = await this.tx.query(sql<MultiplayerGame>`SELECT ${COLUMNS}
      FROM chess_multiplayer_games WHERE id = ${gameId} AND deleted_at IS NULL`);
    return rows[0] ?? null;
  }

  private async readOwned(
    gameId: string,
    ownerId: string
  ): Promise<MultiplayerGame> {
    const rows = await this.tx.query(sql<MultiplayerGame>`SELECT ${COLUMNS}
      FROM chess_multiplayer_games
      WHERE id = ${gameId} AND (white_id = ${ownerId} OR black_id = ${ownerId} OR red_id = ${ownerId} OR blue_id = ${ownerId}) AND deleted_at IS NULL`);
    const game = rows[0];
    if (game === undefined)
      throw new MutationError(
        'CHESS_GAME_UNAVAILABLE',
        'No multiplayer game is available to you.'
      );
    return game;
  }

  async save(
    before: MultiplayerGame,
    after: MultiplayerGame,
    nowMs: number,
    write: {
      readonly server: boolean;
      readonly publish?: {
        readonly createId: () => string;
        readonly synthetic?: boolean;
      };
    }
  ): Promise<MultiplayerGame> {
    const { server, publish } = write;
    const ended = endsGame(before, after);
    const game = await this.finalGame(before, after, nowMs, server);
    await this.tx.run(updateGameRow(game, nowMs));
    if (!server) return game;
    await Promise.all([
      publish === undefined
        ? Promise.resolve()
        : publishMatchGame(
            {
              tx: this.tx,
              env: { now: () => new Date(nowMs), createId: publish.createId },
            },
            game
          ),
      this.afterServerWrite(before, game, nowMs, {
        ended,
        synthetic: publish?.synthetic,
      }),
    ]);
    return game;
  }

  private async finalGame(
    before: MultiplayerGame,
    after: MultiplayerGame,
    nowMs: number,
    server: boolean
  ): Promise<MultiplayerGame> {
    const ended = endsGame(before, after);
    const stopped = ended ? stopMultiplayerClock(before, after, nowMs) : after;
    return server && ended
      ? await rateFinishedGame(this.tx, stopped, nowMs)
      : stopped;
  }

  private async afterServerWrite(
    before: MultiplayerGame,
    game: MultiplayerGame,
    nowMs: number,
    options: {
      readonly ended: boolean;
      readonly synthetic?: boolean | undefined;
    }
  ): Promise<void> {
    await Promise.all([
      recordGameTransition(this.tx, {
        before,
        after: game,
        nowMs,
        ...(options.synthetic === undefined
          ? {}
          : { synthetic: options.synthetic }),
      }),
      options.ended
        ? changeAvailabilities(this.tx, {
            ownerIds: multiplayerPeople(game),
            available: true,
            nowMs,
          })
        : Promise.resolve(),
      scheduleMultiplayerDeadline(this.tx, game, nowMs),
      scheduleMultiplayerNotices(this.tx, { before, after: game }, nowMs),
    ]);
  }

  async readReceipt(
    ownerId: string,
    requestId: string
  ): Promise<{ readonly game_id: string; readonly kind: string } | undefined> {
    const rows = await this.tx.query(sql<{ game_id: string; kind: string }>`
      SELECT game_id, kind FROM chess_multiplayer_commands WHERE owner_id = ${ownerId} AND request_id = ${requestId}`);
    return rows[0];
  }

  checkReceipt(
    receipt: { readonly game_id: string; readonly kind: string } | undefined,
    gameId: string,
    kind: string
  ): boolean {
    if (receipt === undefined) return false;
    if (receipt.game_id !== gameId || receipt.kind !== kind)
      throw new MutationError(
        'CHESS_REQUEST_REUSED',
        'That request belongs to another multiplayer command.'
      );
    return true;
  }

  async repeated(
    ownerId: string,
    requestId: string,
    gameId: string,
    kind: string
  ): Promise<boolean> {
    const receipt = await this.readReceipt(ownerId, requestId);
    return this.checkReceipt(receipt, gameId, kind);
  }

  async remember(
    ownerId: string,
    requestId: string,
    gameId: string,
    kind: string
  ): Promise<void> {
    await this.tx.run(sql`INSERT INTO chess_multiplayer_commands (id, owner_id, request_id, game_id, kind)
      VALUES (${JSON.stringify([ownerId, requestId])}, ${ownerId}, ${requestId}, ${gameId}, ${kind})`);
  }
}
