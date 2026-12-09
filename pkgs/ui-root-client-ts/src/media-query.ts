// @io-wall-ok platform
import { type Accessor, createSignal, onCleanup } from 'solid-js';

export type MediaQuerySource = {
  readonly matches: boolean;
  readonly addEventListener: (type: 'change', listener: () => void) => void;
  readonly removeEventListener: (type: 'change', listener: () => void) => void;
};

function defaultMatchMedia(): ((q: string) => MediaQuerySource) | undefined {
  if (typeof window === 'undefined') return undefined;
  const fn = window.matchMedia;
  return typeof fn === 'function' ? fn.bind(window) : undefined;
}

export function createMediaQuery(
  query: string,
  matchMedia:
    | ((q: string) => MediaQuerySource)
    | undefined = defaultMatchMedia()
): Accessor<boolean> {
  if (matchMedia === undefined) return () => false;
  const mq = matchMedia(query);
  const [matches, setMatches] = createSignal(mq.matches);
  const onChange = (): void => {
    setMatches(mq.matches);
  };
  mq.addEventListener('change', onChange);
  onCleanup(() => mq.removeEventListener('change', onChange));
  return matches;
}

export const HOVER_CAPABLE_QUERY = '(hover: hover) and (pointer: fine)';

export function useHoverCapable(): Accessor<boolean> {
  return createMediaQuery(HOVER_CAPABLE_QUERY);
}
