/** @jsxImportSource @solidjs/web */

import type { JSX } from '@solidjs/web';
import {
  createContext,
  onCleanup,
  onSettled,
  untrack,
  useContext,
} from 'solid-js';

import { finishOpeningAfterFonts } from './finish-opening-after-fonts';

type Opening = {
  readonly ready: () => void | (() => void);
  readonly quietActivity: () => boolean;
  /** Runs `callback` once the app is on screen (now, if it is). */
  readonly afterReveal: (callback: () => void) => void;
};

const OpeningContext = createContext<Opening | null>(null);
export const useBrowserOpening = (): Opening | null =>
  useContext(OpeningContext);

/**
 * The document shows only the app's canvas. The app stays hidden until its
 * first route or recovery has settled and its fonts have loaded, then appears
 * in one frame: no interim layout is ever drawn, so nothing can shift.
 */
export function BrowserOpening(props: {
  readonly root: HTMLElement;
  readonly children: JSX.Element;
}): JSX.Element {
  const root = untrack(() => props.root);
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
    // Initial data can still be arriving. Give explicit actions their normal
    // progress feedback without turning those outstanding reads into spinners.
    const options = { capture: true, signal: interactions.signal };
    root.addEventListener('click', resumeActivity, options);
    root.addEventListener('keydown', resumeActivity, options);
    window?.addEventListener('popstate', resumeActivity, options);
    for (const callback of revealed.splice(0)) callback();
  };
  return (
    <OpeningContext
      value={{
        ready: () =>
          opening === null
            ? undefined
            : finishOpeningAfterFonts({
                fonts: document.fonts,
                finish: reveal,
              }),
        quietActivity: () => !interactions.signal.aborted,
        afterReveal: (callback) => {
          if (opening === null) callback();
          else revealed.push(callback);
        },
      }}
    >
      {props.children}
    </OpeningContext>
  );
}

/** Inside the loading boundary so a suspended route keeps the app hidden. */
export function OpeningContent(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const opening = useBrowserOpening();
  if (opening !== null) onSettled(opening.ready);
  return <>{props.children}</>;
}
