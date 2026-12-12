import type { AppGrantKey } from '@libs/permissions-shared-ts/permission-catalog';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  Message,
  MessageNamespace,
} from '@pkgs/message-shared-ts/message';
import type { MessageRouter } from '@pkgs/message-shared-ts/router';
import type { ROOM_SERVICE_GRANT } from '@pkgs/room-root-shared-ts/service-identity';
import type {
  HandleResult,
  RoomEffect,
  RoomModule,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { GameAutomation } from '@pkgs/turn-game-shared-ts/game-automation';
import type { GamePresentation } from '@pkgs/turn-game-shared-ts/game-presentation';
import type {
  RegisteredGame,
  RegisteredTurnGame,
  TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { PuzzleContent } from '@pkgs/turn-game-shared-ts/puzzle-content';
import type { Random } from '@pkgs/uuid-shared-ts/create-id';
import type { JSX } from '@solidjs/web';
import { GamesRoomAttr } from './games';
import type { SpaceFeedProjector } from './space-feed';
import { SpaceMembersRoomAttr } from './space-members-messages';

export type GameRouterEntry<TCtx, TReturn> = {
  readonly namespace: MessageNamespace;
  readonly router: MessageRouter<RoomState, TCtx, TReturn>;
};

export function mergeGameRouterEntries<TCtx, TReturn>(
  entries: readonly GameRouterEntry<TCtx, TReturn>[]
): GameRouterEntry<TCtx, TReturn>[] {
  const byPrefix = new Map<string, GameRouterEntry<TCtx, TReturn>[]>();
  for (const entry of entries) {
    const group = byPrefix.get(entry.namespace.prefix) ?? [];
    group.push(entry);
    byPrefix.set(entry.namespace.prefix, group);
  }
  return [...byPrefix.values()].map((group) =>
    group.length === 1
      ? present(group[0], 'group[0]')
      : {
          namespace: present(group[0], 'group[0]').namespace,
          router: mergedRouter(group.map((entry) => entry.router)),
        }
  );
}

function mergedRouter<TCtx, TReturn>(
  routers: readonly MessageRouter<RoomState, TCtx, TReturn>[]
): MessageRouter<RoomState, TCtx, TReturn> {
  const handling = (msg: Message) => {
    const found = routers.filter((router) => router.has(msg));
    if (found.length > 1)
      throw new Error(
        `${msg.type} is handled by more than one game router — one module owns each message`
      );
    return found[0];
  };
  const merged: MessageRouter<RoomState, TCtx, TReturn> = {
    on() {
      throw new Error('a merged game router takes no further handlers');
    },
    dispatch(state, ctx, msg, fallback) {
      const router = handling(msg);
      return router === undefined
        ? fallback(state, ctx, msg)
        : router.dispatch(state, ctx, msg, fallback);
    },
    has: (msg) => handling(msg) !== undefined,
  };
  return merged;
}

export type GameCommandContext = {
  readonly identity: string;
  readonly ts: number;
  readonly commandId: string;
  readonly random: Random;
  readonly authority: boolean;
};

export type SharedGameModule = {
  readonly id: string;
  readonly bind: (rules: TurnGames) => GameDefinition;
};

export type GameOwnRoom = {
  readonly commandRouters: readonly GameRouterEntry<
    GameCommandContext,
    HandleResult
  >[];
  readonly eventRouters: readonly GameRouterEntry<void, RoomState>[];
  readonly initialState?: () => RoomState;
};

export type GameDefinition = GameOwnRoom & {
  readonly id: string;
  readonly automation?: GameAutomation<never>;
  readonly turnGame?: RegisteredTurnGame;
  readonly puzzleContent?: PuzzleContent;
  readonly registration?: RegisteredGame;
  readonly createRuntime?: NonNullable<
    RoomModule<RoomState, Message, Message, string>['live']
  >['start'];
  readonly sharedModules?: readonly SharedGameModule[];
  readonly matchRooms?: readonly RoomModule<
    RoomState,
    Message,
    Message,
    string
  >[];
  readonly recoverLocalEffects?: (state: RoomState) => readonly RoomEffect[];
  readonly prepareLocalCommand?: (
    state: RoomState,
    payload: Message,
    now: number,
    random: Random
  ) => Message;
  readonly audience?: (event: Message) => readonly string[] | null;
  readonly recoverEffects: (state: RoomState) => readonly RoomEffect[];
  readonly availabilityChange?: RoomModule<
    RoomState,
    Message,
    Message,
    string
  >['connections']['availabilityChange'];
  readonly reactToSpaceEvent?: (
    state: RoomState,
    ctx: GameCommandContext,
    event: Message
  ) => HandleResult | null;
  readonly holdsSpace?: (state: RoomState) => string | null;
  readonly feed?: SpaceFeedProjector;
  readonly permissionForCommand?: (
    command: Message,
    topic: string
  ) => {
    readonly key: AppGrantKey | typeof ROOM_SERVICE_GRANT;
    readonly reason: string;
  } | null;
};

export type GameClientMode = {
  readonly game: string;
  readonly name: string;
};

export type GameQuickActionKind =
  | 'puzzles'
  | 'puzzle-packs'
  | 'matchmaking'
  | 'vs-bot'
  | 'vs-human'
  | 'puzzle-build'
  | 'learn';

export type GameClientAction = {
  readonly kind: GameQuickActionKind;
  readonly screen: string;
  readonly featured?: boolean;
};

export type GameClientMenuProps = {
  onBackToGames: () => void;
};

export type GameClientDefinition = {
  readonly presentation?: GamePresentation<JSX.Element>;
  readonly id: string;
  readonly title: string;
  readonly caption?: string;
  readonly players?: number;
  readonly bots: boolean;
  readonly motif: string;
  readonly family?: string;
  readonly mode?: GameClientMode;
  readonly actions?: readonly GameClientAction[];
  readonly MainMenu: (props: GameClientMenuProps) => JSX.Element;
  readonly SessionEffects?: () => JSX.Element;
};

export function gameRoomMembers(state: RoomState) {
  return SpaceMembersRoomAttr.seats.from(state);
}
export function activeGameId(state: RoomState) {
  return GamesRoomAttr.selected.from(state);
}
