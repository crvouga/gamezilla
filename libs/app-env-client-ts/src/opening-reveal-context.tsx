import type { JSX } from '@solidjs/web';
import { createContext, useContext } from 'solid-js';

export type AfterOpeningReveal = (callback: () => void) => void;

const OpeningRevealContext = createContext<AfterOpeningReveal | null>(null);

export function OpeningRevealProvider(props: {
  readonly afterReveal: AfterOpeningReveal;
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <OpeningRevealContext value={props.afterReveal}>
      {props.children}
    </OpeningRevealContext>
  );
}

export function useAfterOpeningReveal(): AfterOpeningReveal | null {
  return useContext(OpeningRevealContext);
}
