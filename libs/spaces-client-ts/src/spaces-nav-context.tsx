/**
 * Spaces-package back-button registry.
 *
 * Each spaces screen renders at most one {@link DefineBackButton} to declare
 * its back behavior; the package shell ({@link SpacesNavProvider}) collects
 * the registrations and exposes the active handler to the chrome via
 * {@link useSpacesNavBack}. The actual button is rendered once by the chrome
 * (mobile top bar or wide rail header) instead of per-screen.
 *
 * Registration semantics: the most recently registered handler wins. In our
 * codebase only one DefineBackButton is mounted at a time per provider, so
 * the simple stack is sufficient and predictable.
 */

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
  /** Active back handler, or `null` when no screen has registered one. */
  readonly current: SpacesNavBackHandler | null;
  /** The active back control's destination name, when it gave one. */
  readonly label: string | undefined;
  /** The selected game's name, while its choices or a screen they open show. */
  readonly place: string | undefined;
  /** What the showing screen calls itself, when it said: `Game history`. */
  readonly title: string | undefined;
  /** Names (or, with `undefined`, clears) the showing screen for the bar. */
  readonly setTitle: (id: string, title: string | undefined) => void;
  /** Names (or, with `undefined`, clears) the selected game for the bar. */
  readonly setPlace: (id: string, name: string | undefined) => void;
  /** Pass a non-null handler to register/replace, `null` to clear. */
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
  // Keyed on the handler alone, so a label change never rebuilds the bar.
  const current = createMemo<SpacesNavBackHandler | null>(
    () => top()?.handler ?? null
  );
  // The phone's Back is the bar's Back: up one screen while a screen offers
  // one, and out of the space only from the screen that offers none.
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

/** Read-only accessor used by the chrome to render the back affordance. */
export function useSpacesNavBack(): Accessor<SpacesNavBackHandler | null> {
  const nav = useSpacesNavContext();
  return () => nav.current;
}

/** The chrome back control's destination name, when the screen gave one. */
export function useSpacesNavBackLabel(): Accessor<string | undefined> {
  const nav = useSpacesNavContext();
  return () => nav.label;
}

/**
 * The selected game's name, for the bar's trail (`Friday game night ›
 * Chess`); `undefined` on the space's list of games.
 */
export function useSpacesNavPlace(): Accessor<string | undefined> {
  const nav = useSpacesNavContext();
  return () => nav.place;
}

/** What the showing screen calls itself, when it said; else none. */
export function useSpacesNavTitle(): Accessor<string | undefined> {
  const nav = useSpacesNavContext();
  return () => nav.title;
}

/**
 * Names this screen in the space's top bar (`Game history`, `Puzzle stats`)
 * while it is mounted. A screen that mounts none is titled with its game's
 * name. The latest registration wins, as with {@link DefineBackButton}.
 */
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
  /** Invoked when the user taps the chrome-rendered back button. */
  onPress: () => void;
  /**
   * Where back goes, named for the chrome ("Games"), so leaving the room
   * and moving within it never read alike. "Back" when omitted.
   */
  label?: string | undefined;
};

/**
 * Declarative back-handler registration. Mount inside any spaces screen
 * that wants the chrome to expose a back button; unmount removes the
 * handler automatically. Latest registration wins, so navigating between
 * sibling screens works without manual coordination.
 *
 * @example
 * ```tsx
 * function ChessSettingsScreen() {
 *   const gameScreen = useGameScreen();
 *   return (
 *     <>
 *       <DefineBackButton onPress={() => gameScreen.showChoices()} />
 *       <MainMenuScreen items={items} />
 *     </>
 *   );
 * }
 * ```
 */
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

/** The game's choices' name, for a Back that returns to them; else none. */
export function useGameChoicesName(): Accessor<string | undefined> {
  return useContext(GameChoicesNameContext);
}
