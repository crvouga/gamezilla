import type {
  GameCommandContext,
  SharedGameModule,
} from '@libs/spaces-shared-ts/game';
import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { createMessageRouter } from '@pkgs/message-shared-ts/router';
import type { HandleResult, RoomState } from '@pkgs/room-root-shared-ts/types';

export type ContentTrails = Readonly<
  Record<string, Readonly<Record<string, string | null>>>
>;

const GAME_KEY = /^[a-z][a-z0-9-]{0,63}$/;
const TRAIL_LIMIT = 4096;
const IDENTITY_LIMIT = 256;

function isGameKey(value: unknown): value is string {
  return typeof value === 'string' && GAME_KEY.test(value);
}

function isIdentity(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= IDENTITY_LIMIT
  );
}

function isTrail(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === 'string' &&
      value.length > 0 &&
      value.length <= TRAIL_LIMIT)
  );
}

function readGames(value: unknown): Record<string, string | null> {
  if (!isPlainRecord(value)) return {};
  const games: Record<string, string | null> = {};
  for (const [game, trail] of Object.entries(value))
    if (isGameKey(game) && isTrail(trail)) games[game] = trail;
  return games;
}

function readContentTrails(value: unknown): ContentTrails {
  if (!isPlainRecord(value)) return {};
  const trails: Record<string, Record<string, string | null>> = {};
  for (const [identity, games] of Object.entries(value))
    if (isIdentity(identity)) trails[identity] = readGames(games);
  return trails;
}

const trailNs = createAttrNamespace('puzzle-content', 'trail');

export const ContentTrailAttr = {
  byPerson: trailNs.json('by-person', readContentTrails),
} as const;

export function contentTrailOf(
  state: RoomState,
  identity: string,
  game: string
): string | null | undefined {
  return ContentTrailAttr.byPerson.from(state)[identity]?.[game];
}

export type ShowContentTrailPayload = {
  readonly game: string;
  readonly trail: string | null;
};

function validateShowContentTrail(
  payload: unknown
): payload is ShowContentTrailPayload {
  return (
    isPlainRecord(payload) &&
    isGameKey(payload['game']) &&
    isTrail(payload['trail'])
  );
}

export type ContentTrailShownPayload = ShowContentTrailPayload & {
  readonly identity: string;
};

function validateContentTrailShown(
  payload: unknown
): payload is ContentTrailShownPayload {
  return (
    isPlainRecord(payload) &&
    isIdentity(payload['identity']) &&
    validateShowContentTrail(payload)
  );
}

export const contentTrailCmdNs = createMessageNamespace('content-trail-cmd');
export const ShowContentTrail = contentTrailCmdNs(
  'show',
  validateShowContentTrail
);

export const contentTrailEvtNs = createMessageNamespace('content-trail-evt');
export const ContentTrailShown = contentTrailEvtNs(
  'shown',
  validateContentTrailShown
);

export const contentTrailCommandRouter = createMessageRouter<
  RoomState,
  GameCommandContext,
  HandleResult
>(contentTrailCmdNs).on(ShowContentTrail, (state, ctx, cmd) =>
  contentTrailOf(state, ctx.identity, cmd.payload.game) === cmd.payload.trail
    ? { ok: true, events: [] }
    : {
        ok: true,
        events: [
          ContentTrailShown({
            identity: ctx.identity,
            game: cmd.payload.game,
            trail: cmd.payload.trail,
          }),
        ],
      }
);

export const contentTrailEventReducer = createMessageRouter<
  RoomState,
  void,
  RoomState
>(contentTrailEvtNs).on(ContentTrailShown, (state, _ctx, ev) => {
  const trails = ContentTrailAttr.byPerson.from(state);
  const { identity, game, trail } = ev.payload;
  return {
    ...state,
    ...ContentTrailAttr.byPerson({
      ...trails,
      [identity]: { ...trails[identity], [game]: trail },
    }),
  };
});

export const CONTENT_TRAILS: SharedGameModule = {
  id: 'puzzle-content-trail',
  bind: () => ({
    id: 'puzzle-content-trail',
    commandRouters: [
      { namespace: contentTrailCmdNs, router: contentTrailCommandRouter },
    ],
    eventRouters: [
      { namespace: contentTrailEvtNs, router: contentTrailEventReducer },
    ],
    recoverEffects: () => [],
  }),
};
