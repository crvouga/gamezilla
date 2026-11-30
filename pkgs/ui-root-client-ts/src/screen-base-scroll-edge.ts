import { type Accessor, createSignal, onSettled } from 'solid-js';
import { bodyScrolledPastTop } from './screen-base-logic';

export function useBodyScrolled(
  root: () => HTMLElement | undefined
): Accessor<boolean> {
  const [scrolled, setScrolled] = createSignal(false);
  onSettled(() => {
    const host = root();
    if (host === undefined) return undefined;
    const onScroll = (event: Event): void => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const next = bodyScrolledPastTop(target);
      if (next !== undefined) setScrolled(next);
    };
    host.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () =>
      host.removeEventListener('scroll', onScroll, { capture: true });
  });
  return scrolled;
}
