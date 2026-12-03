import { useDeviceBack } from '@pkgs/ui-root-client-ts/app-router';
import { useConfirmNavigation } from '@pkgs/ui-root-client-ts/pending-navigation';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  useContext,
} from 'solid-js';

export type SpacesNavBackHandler = () => void;

type Entry = {
  readonly id: string;
  readonly handler: SpacesNavBackHandler;
  readonly label: string | undefined;
};

type SpacesNavContextValue = {
  readonly current: SpacesNavBackHandler | null;
  readonly label: string | undefined;
  readonly place: string | undefined;
  readonly title: string | undefined;
  readonly setTitle: (id: string, title: string | undefined) => void;
  readonly setPlace: (id: string, name: string | undefined) => void;
  readonly setHandler: (
    id: string,
    handler: SpacesNavBackHandler | null,
    label?: string | undefined
  ) => void;
};

const SpacesNavContext = createContext<SpacesNavContextValue | null>(null);

export type SpacesNavProviderProps = {
  children: JSX.Element;
};

export function SpacesNavProvider(props: SpacesNavProviderProps): JSX.Element {
  const [entries, setEntries] = createSignal<readonly Entry[]>([]);
  const [places, setPlaces] = createSignal<
    readonly { readonly id: string; readonly name: string }[]
  >([]);
  const [titles, setTitles] = createSignal<
    readonly { readonly id: string; readonly title: string }[]
  >([]);
  const setTitle: SpacesNavContextValue['setTitle'] = (id, title) => {
    setTitles((prev) => {
      const filtered = prev.filter((e) => e.id !== id);
      return title === undefined ? filtered : [...filtered, { id, title }];
    });
  };
  const setPlace: SpacesNavContextValue['setPlace'] = (id, name) => {
    setPlaces((prev) => {
      const filtered = prev.filter((e) => e.id !== id);
      return name === undefined ? filtered : [...filtered, { id, name }];
    });
  };

  const setHandler: SpacesNavContextValue['setHandler'] = (
    id,
    handler,
    label
  ) => {
    setEntries((prev) => {
      const filtered = prev.filter((e) => e.id !== id);
      if (handler === null) return filtered;
      return [...filtered, { id, handler, label }];
    });
  };

  const top = createMemo<Entry | null>(() => entries().at(-1) ?? null);
  const current = createMemo<SpacesNavBackHandler | null>(
    () => top()?.handler ?? null
  );
  useDeviceBack(() => current() ?? undefined, '/');

  const value: SpacesNavContextValue = {
    get current() {
      return current();
    },
    get label() {
      return top()?.label;
    },
    get place() {
      return places().at(-1)?.name;
    },
    get title() {
      return titles().at(-1)?.title;
    },
    setTitle,
    setPlace,
    setHandler,
  };

  return <SpacesNavContext value={value}>{props.children}</SpacesNavContext>;
}

function useSpacesNavContext(): SpacesNavContextValue {
  const v = useContext(SpacesNavContext);
  if (v === null) {
    throw new Error(
      'Spaces nav hooks must be used within <SpacesNavProvider>.'
    );
  }
  return v;
}

export function useSpacesNavBack(): Accessor<SpacesNavBackHandler | null> {
  const nav = useSpacesNavContext();
  return () => nav.current;
}

export function useSpacesNavBackLabel(): Accessor<string | undefined> {
  const nav = useSpacesNavContext();
  return () => nav.label;
}

export function useSpacesNavPlace(): Accessor<string | undefined> {
  const nav = useSpacesNavContext();
  return () => nav.place;
}

export function useSpacesNavTitle(): Accessor<string | undefined> {
  const nav = useSpacesNavContext();
  return () => nav.title;
}

export function DefineSpaceTitle(props: { readonly title: string }): null {
  const nav = useContext(SpacesNavContext);
  const id = createUniqueId();
  createEffect(
    () => props.title,
    (title) => {
      nav?.setTitle(id, title);
      return () => nav?.setTitle(id, undefined);
    }
  );
  return null;
}

export type DefineBackButtonProps = {
  onPress: () => void;
  label?: string | undefined;
};

export function DefineBackButton(props: DefineBackButtonProps): null {
  const nav = useSpacesNavContext();
  const { setHandler } = nav;
  const confirmNavigation = useConfirmNavigation();
  const id = createUniqueId();

  createEffect(
    () => props.label,
    (label) => {
      setHandler(id, () => confirmNavigation(() => props.onPress()), label);
      return () => setHandler(id, null);
    }
  );

  return null;
}

const GameChoicesNameContext = createContext<Accessor<string | undefined>>(
  () => undefined
);

/**
 * Names the selected game's choices (the game's own menu, titled with its
 * name) for every screen they open, so a Back that returns there says
 * where it goes ("‹ Connect Four"), as the menu's own Back says "Games".
 * It also names the game to the space's bar, whose trail then reads
 * "Friday game night › Connect Four" while any of them shows.
 */
export function GameChoicesName(props: {
  readonly name: string;
  readonly children: JSX.Element;
}): JSX.Element {
  const nav = useContext(SpacesNavContext);
  const id = createUniqueId();
  createEffect(
    () => props.name,
    (name) => {
      nav?.setPlace(id, name);
      return () => nav?.setPlace(id, undefined);
    }
  );
  return (
    <GameChoicesNameContext value={() => props.name}>
      {props.children}
    </GameChoicesNameContext>
  );
}

export function useGameChoicesName(): Accessor<string | undefined> {
  return useContext(GameChoicesNameContext);
}
