import type { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import type {
  RoomCommandPayload,
  RoomError,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
export type RoomHarnessClient<
  S extends RoomState = RoomState,
  C extends RoomCommandPayload = RoomCommandPayload,
  E extends RoomEvent = RoomEvent,
> = {
  readonly id: string;
  readonly identity: string;
  readonly clientId: string;
  readonly dispatch: (payload: C) => void;
  readonly snapshot: () => S;
  readonly hash: () => string;
  readonly isSynced: () => boolean;
  readonly isConnected: () => boolean;
  readonly isCrashed: () => boolean;
  readonly room: () => RoomClient<S, C, E, string> | null;
  readonly disconnect: () => Promise<void>;
  readonly connect: () => Promise<void>;
  readonly lastRejection: () => RoomError | null;
  readonly injectToServer: (
    raw: unknown,
    opts?: { readonly direct?: boolean }
  ) => void;
  readonly injectFromServer: (raw: unknown) => void;
};

export type RoomHarnessNode = {
  readonly disconnect: () => Promise<void>;
  readonly reconnect: () => Promise<void>;
  readonly takeOver: () => Promise<void>;
  readonly crash: () => Promise<void>;
  readonly restart: (opts?: {
    readonly wipeStorage?: boolean;
  }) => Promise<void>;
  readonly clearLocalData: () => Promise<void>;
  readonly now: () => number;
};
