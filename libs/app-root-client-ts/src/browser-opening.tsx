import { OpeningRevealProvider } from '@libs/app-env-client-ts/opening-reveal-context';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { finishOpeningAfterFonts } from '@pkgs/ui-root-shared-ts/fonts';
import type { JSX } from '@solidjs/web';
import {
  createContext,
  onCleanup,
  onSettled,
  untrack,
  useContext,
} from 'solid-js';

export type Opening = {
  readonly queryTimers: () => Timers | null;
  readonly ready: () => void | (() => void);
  readonly quietActivity: () => boolean;
  readonly afterReveal: (callback: () => void) => void;
};

export const PASS_THROUGH_OPENING: Opening = {
  queryTimers: () => null,
  ready: () => undefined,
  quietActivity: () => false,
  afterReveal: (callback) => callback(),
};

const OpeningContext = createContext<Opening | null>(null);
export const useBrowserOpening = (): Opening | null =>
  useContext(OpeningContext);
export const useOpening = (): Opening =>
  useContext(OpeningContext) ?? PASS_THROUGH_OPENING;

export function BrowserOpening(props: {
  readonly root: HTMLElement;
  readonly timers: Timers;
  readonly children: JSX.Element;
}): JSX.Element {
  const root = untrack(() => props.root);
  const timers = untrack(() => props.timers);
  let opening = root.ownerDocument.querySelector<HTMLElement>(
    '[data-startup-shell]'
  );
  if (opening === null) return props.children;
  const document = root.ownerDocument;
  const window = document.defaultView;
  const interactions = new AbortController();
  const revealed: (() => void)[] = [];
  onCleanup(() => interactions.abort());
  const resumeActivity = (): void => interactions.abort();
  const reveal = (): void => {
    if (opening === null) return;
    opening.remove();
    opening = null;
    const options = { capture: true, signal: interactions.signal };
    root.addEventListener('click', resumeActivity, options);
    root.addEventListener('keydown', resumeActivity, options);
    window?.addEventListener('popstate', resumeActivity, options);
    for (const callback of revealed.splice(0)) timers.setTimeout(callback, 0);
  };
  const afterReveal = (callback: () => void): void => {
    if (opening === null) callback();
    else revealed.push(callback);
  };
  return (
    <OpeningRevealProvider afterReveal={afterReveal}>
      <OpeningContext
        value={{
          queryTimers: () => (opening === null ? null : timers),
          ready: () =>
            opening === null
              ? undefined
              : finishOpeningAfterFonts({
                  fonts: document.fonts,
                  timers,
                  finish: () => {
                    timers.setTimeout(reveal, 0);
                  },
                }),
          quietActivity: () => !interactions.signal.aborted,
          afterReveal,
        }}
      >
        {props.children}
      </OpeningContext>
    </OpeningRevealProvider>
  );
}

export function OpeningContent(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const opening = useOpening();
  onSettled(opening.ready);
  return <>{props.children}</>;
}
