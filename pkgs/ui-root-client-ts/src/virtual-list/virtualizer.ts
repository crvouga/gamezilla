import {
  elementScroll,
  observeElementOffset,
  observeElementRect,
  type VirtualItem,
  Virtualizer,
  type VirtualizerOptions,
} from '@tanstack/virtual-core';
import {
  type Accessor,
  createMemo,
  createSignal,
  onSettled,
  untrack,
} from 'solid-js';

export type { VirtualItem };

export type ListVirtualizerOptions = Pick<
  VirtualizerOptions<HTMLDivElement, HTMLDivElement>,
  'count' | 'estimateSize' | 'getScrollElement'
> &
  Partial<
    Pick<
      VirtualizerOptions<HTMLDivElement, HTMLDivElement>,
      'overscan' | 'gap' | 'getItemKey' | 'initialRect' | 'observeElementRect'
    >
  >;

export type ListVirtualizer = {
  items: Accessor<readonly VirtualItem[]>;
  totalSize: Accessor<number>;
  measureElement: (element: HTMLDivElement) => void;
};

export function createListVirtualizer(
  options: Accessor<ListVirtualizerOptions>
): ListVirtualizer {
  const [reports, setReports] = createSignal(0);
  let deriving = false;
  const resolved = (): VirtualizerOptions<HTMLDivElement, HTMLDivElement> => ({
    observeElementRect,
    observeElementOffset,
    scrollToFn: elementScroll,
    useAnimationFrameWithResizeObserver: true,
    ...options(),
    onChange: () => {
      if (!deriving) setReports((count) => count + 1);
    },
  });
  const instance = new Virtualizer<HTMLDivElement, HTMLDivElement>(
    untrack(resolved)
  );
  const items = createMemo(
    (): readonly VirtualItem[] => {
      reports();
      deriving = true;
      try {
        instance.setOptions(resolved());
        instance._willUpdate();
        return instance.getVirtualItems();
      } finally {
        deriving = false;
      }
    },
    { equals: false }
  );
  const totalSize = createMemo(() => {
    items();
    return instance.getTotalSize();
  });
  onSettled(() => {
    const unmount = instance._didMount();
    instance._willUpdate();
    setReports((count) => count + 1);
    return unmount;
  });
  return {
    items,
    totalSize,
    measureElement: (element) => {
      instance.measureElement(element);
    },
  };
}
