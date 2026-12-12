import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { SPACE_RECENT_ACTIONS_KEY } from '@libs/spaces-shared-ts/games';
import { createSpaceOpenRoomsPending } from '@libs/spaces-shared-ts/space-open-rooms-pending';
import { SpaceOpenSessionStore } from '@libs/spaces-shared-ts/space-open-session-store';
import { useKvOptional } from '@pkgs/kv-root-client-ts/solid';
import type { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { HistoryStore } from '@pkgs/ui-root-shared-ts/history-store';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { SessionIdentityPort } from '@pkgs/uuid-shared-ts/session-identity';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createMemo,
  createSignal,
  onCleanup,
  useContext,
} from 'solid-js';

import { GameScreenHistory } from './game-screen-history';

type SpaceRoom = RoomClient<RoomState, RoomCommandPayload, RoomEvent, string>;

export type SpaceOpenRoomEntry = {
  readonly admitted: boolean;
  readonly room: SpaceRoom;
  readonly clientId: string;
  readonly isCurrent: () => boolean;
};

type SpaceOpenRoomsApi = {
  readonly history: GameScreenHistory;
  readonly recentActions: HistoryStore;
  readonly getEntry: (spaceId: string) => SpaceOpenRoomEntry | null;
  readonly dispatch: (spaceId: string, payload: RoomCommandPayload) => void;
  readonly viewingIds: Accessor<ReadonlySet<string>>;
  readonly view: (spaceId: string) => () => void;
  readonly clientId: (
    spaceId: string,
    installId: string,
    createId: CreateId
  ) => Promise<string>;
  readonly clearClientId: (spaceId: string, installId: string) => void;
};

const SpaceOpenRoomsContext = createContext<SpaceOpenRoomsApi | null>(null);

const SpaceOpenRoomsEntriesContext = createContext<
  Accessor<ReadonlyMap<string, SpaceOpenRoomEntry>>
>(() => new Map<string, SpaceOpenRoomEntry>());

export type SpaceOpenRoomsRegistrySetter = (
  spaceId: string,
  entry: SpaceOpenRoomEntry | null
) => void;

const SpaceOpenRoomsRegistryContext =
  createContext<SpaceOpenRoomsRegistrySetter | null>(null);

type PendingClearer = (spaceId: string) => void;

const SpaceOpenRoomsPendingClearContext = createContext<PendingClearer | null>(
  null
);

function resolveSpaceId(spaceId: string | Accessor<string>): string {
  return typeof spaceId === 'string' ? spaceId : spaceId();
}

type EntryMap = ReadonlyMap<string, SpaceOpenRoomEntry>;

type PendingRef = {
  readonly current: ReturnType<typeof createSpaceOpenRoomsPending>;
};

function createViewTracking() {
  const [views, setViews] = createSignal<ReadonlyMap<string, number>>(
    new Map()
  );
  const changeView = (spaceId: string, difference: number): void => {
    setViews((previous) => {
      const next = new Map(previous);
      const count = (next.get(spaceId) ?? 0) + difference;
      if (count > 0) next.set(spaceId, count);
      else next.delete(spaceId);
      return next;
    });
  };
  const viewingIds = createMemo(() => new Set(views().keys()));
  return { viewingIds, changeView };
}

function createRegistryWriter(
  committed: { current: EntryMap },
  publish: (next: EntryMap) => void,
  pendingRef: PendingRef
): SpaceOpenRoomsRegistrySetter {
  return (spaceId, entry) => {
    const current = committed.current.get(spaceId) ?? null;
    const unchanged =
      entry === null
        ? current === null
        : current?.room === entry.room &&
          current.clientId === entry.clientId &&
          current.admitted === entry.admitted;
    if (!unchanged) {
      const next = new Map(committed.current);
      if (entry === null) next.delete(spaceId);
      else next.set(spaceId, entry);
      committed.current = next;
      publish(next);
    }
    if (entry?.isCurrent() === true) {
      pendingRef.current.flush(spaceId, (payload) => {
        entry.room.dispatch(payload);
      });
    }
  };
}

type ApiDeps = {
  readonly sessionIdentity: SessionIdentityPort | undefined;
  readonly history: GameScreenHistory;
  readonly recentActions: HistoryStore;
  readonly viewingIds: Accessor<ReadonlySet<string>>;
  readonly changeView: (spaceId: string, difference: number) => void;
  readonly pendingRef: PendingRef;
  readonly committed: { readonly current: EntryMap };
};

function createSpaceOpenRoomsApi(deps: ApiDeps): SpaceOpenRoomsApi {
  const sessionRef: { current: SpaceOpenSessionStore | null } = {
    current: null,
  };
  const { history, recentActions, committed, pendingRef, changeView } = deps;
  onCleanup(() => sessionRef.current?.dispose());
  return {
    history,
    recentActions,
    clientId: (spaceId, installId, createId) => {
      sessionRef.current ??= new SpaceOpenSessionStore(
        createId,
        deps.sessionIdentity
      );
      return sessionRef.current.getOrCreate(spaceId, installId);
    },
    clearClientId: (spaceId, installId) => {
      void sessionRef.current?.clear(spaceId, installId).catch(() => undefined);
      history.forget(spaceId);
    },
    viewingIds: deps.viewingIds,
    view: (spaceId) => {
      changeView(spaceId, 1);
      return () => changeView(spaceId, -1);
    },
    getEntry: (spaceId) => committed.current.get(spaceId) ?? null,
    dispatch: (spaceId, payload) => {
      const entry = committed.current.get(spaceId);
      if (entry?.isCurrent() === true) {
        entry.room.dispatch(payload);
        return;
      }
      pendingRef.current.enqueue(spaceId, payload);
    },
  };
}

/**
 * Registry + dispatch store without open-session slots. Production mounts
 * this via {@link SpaceOpenRoomsProvider}; tests mount it alone so a registry
 * commit notifies {@link useSpaceOpenRoomEntry} consumers.
 */
export function SpaceOpenRoomsStoreProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const [entries, setEntries] = createSignal<EntryMap>(new Map());
  const { viewingIds, changeView } = createViewTracking();
  const pendingRef: PendingRef = { current: createSpaceOpenRoomsPending() };
  const committed: { current: EntryMap } = { current: new Map() };
  const setEntry = createRegistryWriter(
    committed,
    (next) => setEntries(next),
    pendingRef
  );
  const kv = useKvOptional() ?? null;
  const recentActions = new HistoryStore({
    kv,
    storageKey: SPACE_RECENT_ACTIONS_KEY,
    limit: 8,
  });
  void recentActions.hydrate();
  const api = createSpaceOpenRoomsApi({
    sessionIdentity: useOptionalClientEnv()?.sessionIdentity,
    history: new GameScreenHistory(),
    recentActions,
    viewingIds,
    changeView,
    pendingRef,
    committed,
  });
  const clearPending: PendingClearer = (spaceId) => {
    pendingRef.current.clear(spaceId);
  };

  return (
    <SpaceOpenRoomsPendingClearContext value={clearPending}>
      <SpaceOpenRoomsRegistryContext value={setEntry}>
        <SpaceOpenRoomsEntriesContext value={entries}>
          <SpaceOpenRoomsContext value={api}>
            {props.children}
          </SpaceOpenRoomsContext>
        </SpaceOpenRoomsEntriesContext>
      </SpaceOpenRoomsRegistryContext>
    </SpaceOpenRoomsPendingClearContext>
  );
}

export function useSpaceOpenRooms(): SpaceOpenRoomsApi {
  const ctx = useContext(SpaceOpenRoomsContext);
  if (ctx === null) {
    throw new Error(
      'useSpaceOpenRooms: mount SpaceOpenRoomsProvider above this tree'
    );
  }
  return ctx;
}

export function useOptionalSpaceOpenRooms(): SpaceOpenRoomsApi | null {
  return useContext(SpaceOpenRoomsContext);
}

export function useSpaceOpenRoomsRegistry(): SpaceOpenRoomsRegistrySetter {
  const setEntry = useContext(SpaceOpenRoomsRegistryContext);
  if (setEntry === null) {
    throw new Error(
      'useSpaceOpenRoomsRegistry: mount SpaceOpenRoomsProvider above this tree'
    );
  }
  return setEntry;
}

export function useSpaceOpenRoomsPendingClear(): PendingClearer | null {
  return useContext(SpaceOpenRoomsPendingClearContext);
}

export function useSpaceOpenRoomEntry(
  spaceId: string | Accessor<string>
): Accessor<SpaceOpenRoomEntry | null> {
  const entries = useContext(SpaceOpenRoomsEntriesContext);
  return createMemo(() => entries().get(resolveSpaceId(spaceId)) ?? null);
}

export function useSpaceOpenRoomEntries(): Accessor<
  ReadonlyMap<string, SpaceOpenRoomEntry>
> {
  return useContext(SpaceOpenRoomsEntriesContext);
}
