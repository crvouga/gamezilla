import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  flush,
  onSettled,
  useContext,
} from 'solid-js';

import type { ScreenBaseBreadcrumb } from '../screen-base-types';
import { useScreenActive } from '../screen-focus/index';

type ScreenNavigation = {
  readonly titleId: string | undefined;
  readonly breadcrumbs: Accessor<readonly ScreenBaseBreadcrumb[]>;
};

export type AppFrameHeaderOverride = JSX.Element | false | null;

type Entry<T> = { readonly node: T };

type AppFrameChromeContextValue = {
  readonly headerOverride: Accessor<AppFrameHeaderOverride>;
  readonly overrideHeader: (node: AppFrameHeaderOverride) => () => void;
  readonly liveSpace: Accessor<JSX.Element | null>;
  readonly publishLiveSpace: (node: JSX.Element) => () => void;
  readonly dockedPillCount: Accessor<number>;
  readonly publishDockedPill: () => () => void;
  readonly screenNavigation: () => boolean;
  readonly screen: Accessor<ScreenNavigation | null>;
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
  const [dockedPillCount, setDockedPillCount] = createSignal(0);
  const publishDockedPill = (): (() => void) => {
    setDockedPillCount((count) => count + 1);
    return () => setDockedPillCount((count) => count - 1);
  };
  const value: AppFrameChromeContextValue = {
    headerOverride: () => headerOverride() ?? null,
    overrideHeader,
    liveSpace,
    publishLiveSpace,
    dockedPillCount,
    publishDockedPill,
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

export function useSetAppFrameHeader(node: AppFrameHeaderOverride): void {
  const ctx = useContext(AppFrameChromeContext);
  if (ctx === null) return;
  onSettled(() => ctx.overrideHeader(node));
}

export function usePublishLiveSpace(node: JSX.Element): void {
  const ctx = useContext(AppFrameChromeContext);
  if (ctx === null) return;
  onSettled(() => ctx.publishLiveSpace(node));
}

export function usePublishDockedPill(): void {
  const ctx = useContext(AppFrameChromeContext);
  if (ctx === null) return;
  onSettled(() => ctx.publishDockedPill());
}

export function useAppFrameDockedPill(): Accessor<boolean> {
  const ctx = useContext(AppFrameChromeContext);
  return () => (ctx?.dockedPillCount() ?? 0) > 0;
}

export function usePublishScreenNavigation(
  breadcrumbs: Accessor<readonly ScreenBaseBreadcrumb[]>,
  titleId: string | undefined
): Accessor<boolean> {
  const ctx = useContext(AppFrameChromeContext);
  if (ctx === null) return () => false;
  const active = useScreenActive();
  createEffect(active, (isActive) => {
    if (!isActive) return undefined;
    return ctx.publishScreen({ breadcrumbs, titleId });
  });
  return () => ctx.screenNavigation() && ctx.headerOverride() === null;
}

export function useAppFrameBreadcrumbs(): Accessor<
  readonly ScreenBaseBreadcrumb[]
> {
  const ctx = useContext(AppFrameChromeContext);
  return () =>
    ctx?.screenNavigation() === true ? (ctx.screen()?.breadcrumbs() ?? []) : [];
}

export function useAppFrameScreenTitleId(): Accessor<string | undefined> {
  const ctx = useContext(AppFrameChromeContext);
  return () => ctx?.screen()?.titleId;
}

export function useAppFrameLiveSpace(): Accessor<JSX.Element | null> {
  const ctx = useContext(AppFrameChromeContext);
  return () => ctx?.liveSpace() ?? null;
}

export function useAppFrameGlobalTrailing(): Accessor<JSX.Element | null> {
  const ctx = useContext(AppFrameChromeContext);
  return () => ctx?.globalTrailing() ?? null;
}

export function useAppFrameGlobalStatus(): Accessor<JSX.Element | null> {
  const ctx = useContext(AppFrameChromeContext);
  return () => ctx?.globalStatus() ?? null;
}

export function useAppFrameNotifications(): Accessor<JSX.Element | null> {
  const ctx = useContext(AppFrameChromeContext);
  return () => ctx?.notifications() ?? null;
}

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

export function useAppFrameHeaderOverridden(): Accessor<boolean> {
  const ctx = useContext(AppFrameChromeContext);
  return () => (ctx?.headerOverride() ?? null) !== null;
}

type TransitionDocument = Document & {
  startViewTransition: (update: () => void) => unknown;
};

function supportsViewTransition(
  doc: Document | undefined
): doc is TransitionDocument {
  return (
    doc !== undefined &&
    'startViewTransition' in doc &&
    typeof doc.startViewTransition === 'function'
  );
}

export function runShellTransition(change: () => void): void {
  const doc = globalThis.document;
  if (!supportsViewTransition(doc)) {
    change();
    return;
  }
  doc.startViewTransition(() => {
    change();
    flush();
  });
}
