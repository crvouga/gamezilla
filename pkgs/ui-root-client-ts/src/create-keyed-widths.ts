import {
  type Accessor,
  createEffect,
  createSignal,
  onCleanup,
  onSettled,
} from 'solid-js';
import {
  createFrameResizeObserver,
  observeElementResize,
} from './observe-element-resize';

export type KeyedWidths = {
  track: (key: string) => (el: HTMLElement) => void;
  width: (key: string) => number | undefined;
};

export function createKeyedWidths(): KeyedWidths {
  const [widths, setWidths] = createSignal<ReadonlyMap<string, number>>(
    new Map()
  );
  const keys = new Map<Element, string>();
  const record = (el: Element): void => {
    const key = keys.get(el);
    if (key === undefined) return;
    const next = Math.ceil(el.getBoundingClientRect().width);
    if (next <= 0) return;
    setWidths((prev) => {
      if (prev.get(key) === next) return prev;
      const copy = new Map(prev);
      copy.set(key, next);
      return copy;
    });
  };
  let observer: ReturnType<typeof createFrameResizeObserver>;
  onCleanup(() => observer?.disconnect());
  return {
    track: (key) => {
      let tracked: HTMLElement | undefined;
      onSettled(() => {
        const el = tracked;
        if (el === undefined) return undefined;
        keys.set(el, key);
        const view = el.ownerDocument.defaultView;
        if (observer === undefined && view !== null) {
          observer = createFrameResizeObserver(view, (entries) => {
            for (const entry of entries) record(entry.target);
          });
        }
        observer?.observe(el);
        record(el);
        return () => {
          observer?.unobserve(el);
          keys.delete(el);
        };
      });
      return (el) => {
        tracked = el;
      };
    },
    width: (key) => widths().get(key),
  };
}

export function createElementWidth(
  el: Accessor<HTMLElement | null>
): Accessor<number> {
  const [width, setWidth] = createSignal(0);
  createEffect(el, (node) => {
    if (node === null) return undefined;
    const apply = (): void => {
      setWidth(Math.floor(node.getBoundingClientRect().width));
    };
    apply();
    return observeElementResize(node, apply);
  });
  return width;
}
