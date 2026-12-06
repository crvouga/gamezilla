import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk } from '@pkgs/sql-root-shared-ts/sql';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  DealtHandsRules,
  TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { MultiplayerGame } from './game-state';
import { multiplayerOwner, multiplayerSides } from './multiplayer-roster';

export function multiplayerHandsRules(
  game: Pick<MultiplayerGame, 'fen'>,
  rules: TurnGames
): DealtHandsRules | undefined {
  return rules.turnsForPosition(game.fen)?.hands;
}

export function drawsFromIds(createId: () => string): () => number {
  return () => {
    const hex = createId().replace(/[^0-9a-f]/gi, '');
    if (hex.length < 8) throw new Error('an id gives no draw');
    return Number.parseInt(hex.slice(0, 8), 16) / 4_294_967_296;
  };
}

async function writeHands(
  tx: SqlTx,
  game: MultiplayerGame,
  change: { readonly hidden: string; readonly hands: DealtHandsRules },
  nowMs: number
): Promise<void> {
  const iso = new Date(nowMs).toISOString();
  const sides = multiplayerSides(game);
  if (sides.length > 0) {
    const rows = sides.map((side) => [
      JSON.stringify([game.id, side]),
      game.id,
      multiplayerOwner(game, side),
      side,
      change.hands.hand(change.hidden, side),
      iso,
      iso,
      null,
    ]);
    await tx.run(sql`INSERT INTO chess_multiplayer_hands
      (id, game_id, owner_id, side, hand, created_at, updated_at, deleted_at)
      VALUES ${bulk(rows)}
      ON CONFLICT (id) DO UPDATE SET hand = excluded.hand, updated_at = excluded.updated_at`);
  }
  await tx.run(sql`INSERT INTO chess_multiplayer_hidden
    (id, game_id, hidden, created_at, updated_at, deleted_at)
    VALUES (${game.id}, ${game.id}, ${change.hidden}, ${iso}, ${iso}, ${null})
    ON CONFLICT (id) DO UPDATE SET hidden = excluded.hidden, updated_at = excluded.updated_at`);
}

export async function dealMultiplayerHands(
  tx: SqlTx,
  game: MultiplayerGame,
  ports: {
    readonly rules: TurnGames;
    readonly createId: (() => string) | undefined;
    readonly nowMs: number;
  }
): Promise<void> {
  const hands = multiplayerHandsRules(game, ports.rules);
  if (hands === undefined) return;
  if (ports.createId === undefined)
    throw new Error('dealing a matched game needs the server id source');
  const hidden = hands.deal(game.fen, drawsFromIds(ports.createId));
  await writeHands(tx, game, { hidden, hands }, ports.nowMs);
}

export async function readMultiplayerHidden(
  tx: SqlTx,
  gameId: string
): Promise<string | null> {
  const rows = await tx.query(sql<{ hidden: string }>`
    SELECT hidden FROM chess_multiplayer_hidden
    WHERE game_id = ${gameId} AND deleted_at IS NULL`);
  return rows[0]?.hidden ?? null;
}

export function resolveMultiplayerHand(
  game: MultiplayerGame,
  proposal: string,
  input: { readonly hidden: string | null; readonly hands: DealtHandsRules }
): { readonly action: string; readonly hidden: string } {
  if (input.hidden === null)
    throw new MutationError(
      'CHESS_HANDS_UNDEALT',
      'This game has not been dealt yet.'
    );
  const resolution = input.hands.resolve(game.fen, proposal, input.hidden);
  if ('refusal' in resolution)
    throw new MutationError(
      'CHESS_ILLEGAL_MOVE',
      'That multiplayer move is illegal.'
    );
  return resolution;
}

export async function saveMultiplayerHands(
  tx: SqlTx,
  game: MultiplayerGame,
  change: {
    readonly hidden: string;
    readonly rules: TurnGames;
    readonly nowMs: number;
  }
): Promise<void> {
  const hands = multiplayerHandsRules(game, change.rules);
  if (hands !== undefined)
    await writeHands(tx, game, { hidden: change.hidden, hands }, change.nowMs);
}
