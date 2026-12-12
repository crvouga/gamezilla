import { GAME_PLATFORM_NAMESPACE } from '@libs/game-matchmaking-shared-ts/durable-names';
import type {
  GameSession,
  GameSessions,
} from '@libs/game-session-shared-ts/game-session-state';
import { gameSessionUnderWay } from '@libs/game-session-shared-ts/game-session-state';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import type { TopicMapEntry } from '@pkgs/sync-engine-shared-ts/topic-map';
import { z } from 'zod';

export const gameSessionSeats = defineTable({
  domain: GAME_PLATFORM_NAMESPACE,
  name: 'chess_game_session_seats',
  columns: {
    owner_id: 'text',
    space_id: 'text',
    game_session_id: 'text',
    under_way: 'boolean',
  },
  uniqueIndexes: [['owner_id', 'space_id']],
});

export const GAME_SESSION_SEATS_TABLES = [gameSessionSeats] as const;

export const GAME_SESSION_SEATS_TOPIC_MAP = {
  chess_game_session_seats: {
    topics(row, ctx) {
      return [`user:${String(row['owner_id'] ?? ctx.actorId)}`];
    },
  } satisfies TopicMapEntry,
} as const;

export function gameSessionSeatedPeople(game: GameSession): readonly string[] {
  const people = game.sides.flatMap((side) => {
    const seat = game[side];
    return seat.kind === 'person' && seat.person !== undefined
      ? [seat.person]
      : [];
  });
  return [...new Set(people)].sort();
}

export const noteGameSessionSeatsArgs = z.object({
  spaceId: z.string().min(1),
  gameSessionId: z.string().min(1),
  people: z.array(z.string().min(1)).max(8),
  underWay: z.boolean(),
});

export type NoteGameSessionSeats = z.infer<typeof noteGameSessionSeatsArgs>;

export function gameSessionSeatsNote(
  spaceId: string,
  games: GameSessions
): NoteGameSessionSeats | null {
  const game = games.current ?? games.history.at(-1) ?? null;
  if (game === null) return null;
  const underWay = gameSessionUnderWay(games);
  return {
    spaceId,
    gameSessionId: game.id,
    people: underWay ? [...gameSessionSeatedPeople(game)] : [],
    underWay,
  };
}

export function gameSessionSeatsNoteHolds(
  note: NoteGameSessionSeats,
  games: GameSessions
): boolean {
  const current = games.current;
  const playing =
    current !== null &&
    current.id === note.gameSessionId &&
    current.status === 'active';
  if (!note.underWay) return !playing;
  return (
    playing &&
    gameSessionSeatedPeople(current).join('\n') ===
      [...new Set(note.people)].sort().join('\n')
  );
}

export const noteGameSessionSeatsMutation = defineMutation({
  name: 'noteGameSessionSeats',
  args: noteGameSessionSeatsArgs,
  async run(ctx, args) {
    const iso = ctx.env.now().toISOString();
    if (!args.underWay) {
      await ctx.tx.run(sql`UPDATE chess_game_session_seats
        SET under_way = ${false}, updated_at = ${iso}
        WHERE space_id = ${args.spaceId} AND game_session_id = ${args.gameSessionId}
          AND under_way = ${true}`);
      return;
    }
    await ctx.tx.run(sql`UPDATE chess_game_session_seats
      SET under_way = ${false}, updated_at = ${iso}
      WHERE space_id = ${args.spaceId} AND game_session_id <> ${args.gameSessionId}
        AND under_way = ${true}`);
    const people = [...new Set(args.people)];
    if (people.length === 0) return;
    await ctx.tx.run(sql`INSERT INTO chess_game_session_seats
      (id, owner_id, space_id, game_session_id, under_way, created_at, updated_at, deleted_at)
      VALUES ${join(
        people.map(
          (person) =>
            sql`(${`${person}:${args.spaceId}`}, ${person}, ${args.spaceId}, ${args.gameSessionId}, ${true}, ${iso}, ${iso}, ${null})`
        )
      )}
      ON CONFLICT (id) DO UPDATE SET game_session_id = excluded.game_session_id,
        under_way = excluded.under_way, updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at`);
  },
});

export const gameSessionSeatsQuery = defineQuery({
  name: 'gameSessionSeats',
  async run(ctx) {
    return {
      chess_game_session_seats: await ctx.db.query(
        sql`SELECT * FROM chess_game_session_seats WHERE owner_id = ${ctx.env.actorId} ORDER BY id`
      ),
    };
  },
});
