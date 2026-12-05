import { createMessageNamespace } from '@pkgs/message-shared-ts/message';
import { ROOM_SERVICE_IDENTITY } from '@pkgs/room-root-shared-ts/service-identity';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { z } from 'zod';
import { playMultiplayerMove } from './game';
import {
  abortGame,
  acceptDraw,
  declineDraw,
  offerDraw,
  resignGame,
} from './game-decisions';
import type { MultiplayerGame } from './game-state';
import type { MatchRoomGame } from './match-room';

const simpleKinds = z.enum([
  'abort',
  'resign',
  'offer-draw',
  'accept-draw',
  'decline-draw',
  'sync',
]);
const simpleDecision = z.object({ kind: simpleKinds });
const moveDecision = z.object({
  kind: z.literal('move'),
  revision: z.number().int().nonnegative(),
  uci: z.string().min(1).max(256),
  setups: z
    .object({ white: z.string(), black: z.string() })
    .strict()
    .nullable(),
});
const actor = { gameId: z.string().min(1), actorId: z.string().min(1) };
const intentSchema = z.discriminatedUnion('kind', [
  simpleDecision.extend(actor).strict(),
  moveDecision.extend(actor).strict(),
]);
export type MatchDecision =
  | z.infer<typeof simpleDecision>
  | z.infer<typeof moveDecision>;
export type MatchIntent = z.infer<typeof intentSchema>;
export function isMatchIntentKind(value: string): value is MatchIntent['kind'] {
  return value === 'move' || simpleKinds.safeParse(value).success;
}
export const DecideMultiplayerGame = createMessageNamespace('game-match')(
  'decide',
  (value): value is MatchIntent => intentSchema.safeParse(value).success
);

function requireIntentParticipant(
  game: MultiplayerGame,
  intent: MatchIntent
): void {
  const isPlayer = [game.white_id, game.black_id].includes(intent.actorId);
  const isRoomService =
    intent.kind === 'sync' && intent.actorId === ROOM_SERVICE_IDENTITY;
  if (game.id !== intent.gameId || (!isPlayer && !isRoomService))
    throw new MutationError(
      'CHESS_GAME_UNAVAILABLE',
      'No multiplayer game is available to you.'
    );
}

export function decideMatchIntent(
  game: MultiplayerGame,
  intent: MatchIntent,
  context: {
    readonly started: boolean;
    readonly nowMs: number;
    readonly rules: TurnGames;
  }
): MultiplayerGame {
  requireIntentParticipant(game, intent);
  switch (intent.kind) {
    case 'move':
      return playMultiplayerMove(
        game,
        {
          actorId: intent.actorId,
          revision: intent.revision,
          uci: intent.uci,
          setups: intent.setups,
          nowMs: context.nowMs,
        },
        context.rules
      ).game;
    case 'resign':
      return resignGame(game, intent.actorId, context.started);
    case 'abort':
      return abortGame(game, context.started);
    case 'offer-draw':
      return offerDraw(game, intent.actorId);
    case 'accept-draw':
      return acceptDraw(game, intent.actorId);
    case 'decline-draw':
      return declineDraw(game, intent.actorId);
    case 'sync':
      return game;
  }
}

function nullIfAbsent<V>(value: V | null | undefined): V | null {
  return value ?? null;
}

export function multiplayerGameFromRoom(game: MatchRoomGame): MultiplayerGame {
  return {
    ...game,
    red_id: nullIfAbsent(game.red_id),
    blue_id: nullIfAbsent(game.blue_id),
    time_control: nullIfAbsent(game.time_control),
    white_ms: nullIfAbsent(game.white_ms),
    black_ms: nullIfAbsent(game.black_ms),
    red_ms: nullIfAbsent(game.red_ms),
    blue_ms: nullIfAbsent(game.blue_ms),
    clock_at_ms: nullIfAbsent(game.clock_at_ms),
    draw_offer_by: nullIfAbsent(game.draw_offer_by),
    rematch_offer_by: nullIfAbsent(game.rematch_offer_by),
    rematch_of: nullIfAbsent(game.rematch_of),
    white_rating: nullIfAbsent(game.white_rating),
    black_rating: nullIfAbsent(game.black_rating),
    red_rating: nullIfAbsent(game.red_rating),
    blue_rating: nullIfAbsent(game.blue_rating),
    white_rating_diff: nullIfAbsent(game.white_rating_diff),
    black_rating_diff: nullIfAbsent(game.black_rating_diff),
    red_rating_diff: nullIfAbsent(game.red_rating_diff),
    blue_rating_diff: nullIfAbsent(game.blue_rating_diff),
    draw_votes: nullIfAbsent(game.draw_votes),
    rematch_votes: nullIfAbsent(game.rematch_votes),
    setup_ready: nullIfAbsent(game.setup_ready),
  };
}
