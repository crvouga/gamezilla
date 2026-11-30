/** @jsxImportSource @solidjs/web */

import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createMemo,
  createSignal,
  flush,
  onSettled,
  useContext,
} from 'solid-js';

import type { ScreenBaseBreadcrumb } from '../screen-base-types';

/**
 * A wide screen's breadcrumbs and the id of its one page heading, or none
 * when the screen draws its heading in its own content.
 */
type ScreenNavigation = {
  readonly titleId: string | undefined;
  readonly breadcrumbs: Accessor<readonly ScreenBaseBreadcrumb[]>;
};

export type AppFrameHeaderOverride = JSX.Element | false | null;

/** A registration held by identity, so a leaving owner withdraws only its own. */
type Entry<T> = { readonly node: T };

type AppFrameChromeContextValue = {
  readonly headerOverride: Accessor<AppFrameHeaderOverride>;
  /** Registers an override; the returned function withdraws that one only. */
  readonly overrideHeader: (node: AppFrameHeaderOverride) => () => void;
  readonly liveSpace: Accessor<JSX.Element | null>;
  /** Publishes a minimized space's pill; the returned function withdraws it. */
  readonly publishLiveSpace: (node: JSX.Element) => () => void;
  readonly screenNavigation: () => boolean;
  readonly screen: Accessor<ScreenNavigation | null>;
  /** Publishes the mounted wide screen; the returned function withdraws it. */
  readonly publishScreen: (screen: ScreenNavigation) => () => void;
  readonly globalTrailing: Accessor<JSX.Element | null>;
  readonly globalStatus: Accessor<JSX.Element | null>;
  readonly notifications: Accessor<JSX.Element | null>;
};

const AppFrameChromeContext = createContext<AppFrameChromeContextValue | null>(
  null
);

export type AppFrameChromeProviderProps = {
  /**
   * Wide screens publish their breadcrumbs to the `AppBar`: on a subscreen
   * the bar shows them, the page heading included, in place of the app's
   * destinations. Only where an `AppBar` is mounted.
   */
  readonly screenNavigation?: boolean | undefined;
  /** Always-visible trailing chrome (e.g. avatar global menu). */
  readonly globalTrailing?: JSX.Element | undefined;
  /**
   * The status part of the trailing chrome alone (working offline, the
   * connection missing), for a bar that leaves the account menu out.
   */
  readonly globalStatus?: JSX.Element | undefined;
  /**
   * The notifications bell with its unread badge, for a bar that replaces
   * the app bar (a space's), so an invitation is never invisible mid-game.
   */
  readonly notifications?: JSX.Element | undefined;
  readonly children: JSX.Element;
};

function useRegistration<T>(): [Accessor<T | null>, (node: T) => () => void] {
  const [entry, setEntry] = createSignal<Entry<T> | null>(null);
  const node = createMemo(() => entry()?.node ?? null);
  const register = (next: T) => {
    const mine = { node: next };
    setEntry(() => mine);
    return () => {
      setEntry((current) => (current === mine ? null : current));
    };
  };
  return [node, register];
}

/**
 * App-frame chrome registry: screens can override (or hide) the app bar for
 * their lifetime, publish their breadcrumbs into it, and a minimized space
 * publishes its pill into it.
 */
export function AppFrameChromeProvider(
  props: AppFrameChromeProviderProps
): JSX.Element {
  const [headerOverride, overrideHeader] =
    useRegistration<AppFrameHeaderOverride>();
  const [liveSpace, publishLiveSpace] = useRegistration<JSX.Element>();
  const [screen, publishScreen] = useRegistration<ScreenNavigation>();
  const value: AppFrameChromeContextValue = {
    headerOverride: () => headerOverride() ?? null,
    overrideHeader,
    liveSpace,
    publishLiveSpace,
    screenNavigation: () => props.screenNavigation === true,
    screen,
    publishScreen,
    globalTrailing: () => props.globalTrailing ?? null,
    globalStatus: () => props.globalStatus ?? null,
    notifications: () => props.notifications ?? null,
  };
  return (
    <AppFrameChromeContext value={value}>
      {props.children}
    </AppFrameChromeContext>
  );
}

/**
 * Register a header override for the lifetime of the calling component.
 * `false` hides the header; `null` restores the default.
 */
export function useSetAppFrameHeader(node: AppFrameHeaderOverride): void {
  const ctx = useContext(AppFrameChromeContext);
  if (ctx === null) return;
  onSettled(() => ctx.overrideHeader(node));
}

/**
 * Publish a minimized space's `LiveSpacePill` into the app bar for the
 * lifetime of the calling component. Only the wide app bar shows it; on a
 * phone the caller docks the pill above the tab bar itself.
 */
export function usePublishLiveSpace(node: JSX.Element): void {
  const ctx = useContext(AppFrameChromeContext);
  if (ctx === null) return;
  onSettled(() => ctx.publishLiveSpace(node));
}

/**
 * Publish the calling wide screen's breadcrumbs to the app bar for its
 * lifetime. Returns whether the bar is showing them (screen navigation is
 * on and no screen has replaced the bar), so the screen leaves its own
 * trail out; on a subscreen the bar then holds the page heading (`titleId`),
 * unless the screen keeps its heading in its content (`titleId` undefined):
 * a page has one heading.
 */
export function usePublishScreenNavigation(
  breadcrumbs: Accessor<readonly ScreenBaseBreadcrumb[]>,
  titleId: string | undefined
): Accessor<boolean> {
  const ctx = useContext(AppFrameChromeContext);
  if (ctx === null) return () => false;
  onSettled(() => ctx.publishScreen({ breadcrumbs, titleId }));
  return () => ctx.screenNavigation() && ctx.headerOverride() === null;
}

/** The current screen's breadcrumbs; empty when no screen published any. */
export function useAppFrameBreadcrumbs(): Accessor<
  readonly ScreenBaseBreadcrumb[]
> {
  const ctx = useContext(AppFrameChromeContext);
  return () =>
    ctx?.screenNavigation() === true ? (ctx.screen()?.breadcrumbs() ?? []) : [];
}

/** The id of the page heading the app bar draws on a subscreen. */
export function useAppFrameScreenTitleId(): Accessor<string | undefined> {
  const ctx = useContext(AppFrameChromeContext);
  return () => ctx?.screen()?.titleId;
}

/** The pill a minimized space published, for the app bar to show. */
export function useAppFrameLiveSpace(): Accessor<JSX.Element | null> {
  const ctx = useContext(AppFrameChromeContext);
  return () => ctx?.liveSpace() ?? null;
}

export function useAppFrameGlobalTrailing(): Accessor<JSX.Element | null> {
  const ctx = useContext(AppFrameChromeContext);
  return () => ctx?.globalTrailing() ?? null;
}

/**
 * The app's status without its account menu, for a bar that is not the
 * app's own (a space's bar).
 */
export function useAppFrameGlobalStatus(): Accessor<JSX.Element | null> {
  const ctx = useContext(AppFrameChromeContext);
  return () => ctx?.globalStatus() ?? null;
}

/** The notifications bell, for a bar that replaces the app bar. */
export function useAppFrameNotifications(): Accessor<JSX.Element | null> {
  const ctx = useContext(AppFrameChromeContext);
  return () => ctx?.notifications() ?? null;
}

/** Resolved header: an override when registered, else `defaultHeader`. */
export function useAppFrameHeader(
  defaultHeader: () => JSX.Element
): Accessor<JSX.Element> {
  const ctx = useContext(AppFrameChromeContext);
  return () => {
    const override = ctx?.headerOverride() ?? null;
    if (override === false) return null;
    if (override !== null) return override;
    return defaultHeader();
  };
}

/**
 * Whether a screen has replaced or hidden the app bar for its lifetime (an
 * open space draws its own bar in its place).
 */
export function useAppFrameHeaderOverridden(): Accessor<boolean> {
  const ctx = useContext(AppFrameChromeContext);
  return () => (ctx?.headerOverride() ?? null) !== null;
}

type TransitionDocument = Document & {
  startViewTransition?: (update: () => void) => unknown;
};

/**
 * Runs a change of the shell's state (minimizing a space into its pill) as
 * one view transition: the open space carries the `live-space` transition
 * name and so does the pill, so the browser draws the space shrinking into
 * the pill. Reopening is immediate. The motion
 * is `motion.css`'s: transform and opacity only, a plain cross-fade under
 * either reduced-motion setting. Where the browser has no view transitions
 * the change simply happens.
 */
export function runShellTransition(change: () => void): void {
  const doc = globalThis.document as TransitionDocument | undefined;
  if (doc?.startViewTransition === undefined) {
    change();
    return;
  }
  doc.startViewTransition(() => {
    change();
    // Solid batches writes to a microtask; the new state must be in the
    // DOM before the browser takes its "after" picture.
    flush();
  });
}
