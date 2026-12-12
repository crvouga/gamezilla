import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { componentDataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { VirtualListViewport } from '@pkgs/ui-root-shared-ts/virtual-list-types';
import type { JSX } from '@solidjs/web';
import {
  observeElementOffset,
  observeElementRect,
} from '@tanstack/virtual-core';
import { createMemo, createSignal, onSettled, Show, untrack } from 'solid-js';
import { useTestViewport } from '../test-viewport/index';
import type { VirtualListPanelPlace } from '../virtual-list/index';
import { VirtualRows } from '../virtual-list/index';
import {
  createListVirtualizer,
  type ListVirtualizer,
} from '../virtual-list/virtualizer';

export type InlineVirtualListProps<ItemT> = {
  readonly items: readonly ItemT[];
  /** Stable key per item (row identity + measurement cache). */
  readonly keyExtractor: (item: ItemT, index: number) => string;
  readonly renderItem: (item: ItemT, index: number) => JSX.Element;
  /** Estimated row height in px. Defaults to 56. */
  readonly estimateSize?: number | ((index: number) => number) | undefined;
  /** Rows rendered outside the viewport on each side. Defaults to 6. */
  readonly overscan?: number | undefined;
  /** Draw the rows as one `MenuList`-style panel. */
  readonly panel?: boolean | undefined;
  /** Draw the rows as one panel per group (see `VirtualList`). */
  readonly panelGroups?:
    | ((item: ItemT, index: number) => VirtualListPanelPlace)
    | undefined;
  readonly dataSet?: ComponentDataSet | undefined;
};

const DEFAULT_ESTIMATE = 56;
const DEFAULT_OVERSCAN = 6;
const UNBOUNDED_VIEWPORT: VirtualListViewport = {
  width: 1024,
  height: 1_000_000,
};

const MAX_SCROLLER_DEPTH = 256;

function scrollingAncestor(element: HTMLElement): HTMLElement | null {
  let at = element.parentElement;
  for (let depth = 0; depth < MAX_SCROLLER_DEPTH; depth++) {
    if (at === null) return null;
    const overflow = getComputedStyle(at).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return at;
    at = at.parentElement;
  }
  return null;
}

function offsetWithin(element: HTMLElement, scroller: HTMLElement): number {
  const top =
    element.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top +
    scroller.scrollTop;
  return Math.max(0, Math.round(top));
}

const FIRST_PASS_VIEWPORT: VirtualListViewport = { width: 414, height: 900 };

function initialViewport(
  testViewport: VirtualListViewport | null
): VirtualListViewport {
  return testViewport ?? FIRST_PASS_VIEWPORT;
}

type Host = {
  element: HTMLDivElement | undefined;
  scroller: HTMLElement | null;
  resolved: boolean;
};

function resolveScroller(host: Host): HTMLElement | null {
  if (host.resolved) return host.scroller;
  const element = host.element;
  if (element === undefined || !element.isConnected) return null;
  host.scroller = scrollingAncestor(element);
  host.resolved = true;
  return host.scroller;
}

type InlineLocal<ItemT> = Pick<
  InlineVirtualListProps<ItemT>,
  'items' | 'keyExtractor' | 'estimateSize' | 'overscan'
>;

function createInlineVirtualizer<ItemT>(
  local: InlineLocal<ItemT>,
  host: Host,
  margin: () => number,
  testViewport: VirtualListViewport | null
): ListVirtualizer {
  const fallback = testViewport ?? UNBOUNDED_VIEWPORT;
  return createListVirtualizer(() => {
    const items = local.items;
    const keyOf = local.keyExtractor;
    const sized = local.estimateSize;
    return {
      count: items.length,
      overscan: local.overscan ?? DEFAULT_OVERSCAN,
      getScrollElement: () => {
        const scroller = resolveScroller(host);
        return scroller === null && host.resolved
          ? (host.element ?? null)
          : scroller;
      },
      estimateSize: (index: number): number =>
        typeof sized === 'function'
          ? sized(index)
          : (sized ?? DEFAULT_ESTIMATE),
      getItemKey: (index) => {
        const item = items[index];
        return item === undefined ? index : keyOf(item, index);
      },
      scrollMargin: margin(),
      initialRect: untrack(() => initialViewport(testViewport)),
      observeElementRect: (instance, cb) =>
        host.scroller === null
          ? cb(fallback)
          : observeElementRect(instance, cb),
      observeElementOffset: (instance, cb) =>
        host.scroller === null
          ? cb(0, false)
          : observeElementOffset(instance, cb),
    };
  });
}

function createScrollMargin(host: Host): () => number {
  const [layout, setLayout] = createSignal(0);
  onSettled(() => {
    const scroller = resolveScroller(host);
    setLayout((n) => n + 1);
    if (scroller === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setLayout((n) => n + 1));
    observer.observe(scroller.firstElementChild ?? scroller);
    return () => observer.disconnect();
  });
  return createMemo(() => {
    layout();
    const scroller = host.scroller;
    const element = host.element;
    if (scroller === null || element === undefined) return 0;
    return offsetWithin(element, scroller);
  });
}

/**
 * `InlineVirtualList` -- a windowed list that scrolls with the page it sits
 * in rather than in a box of its own, for long collections below other
 * content (a profile's activity or friends under its header).
 *
 * Only rows inside the page's viewport (plus overscan) touch the DOM; the
 * list reserves its full estimated height so the page scrollbar and the
 * content after the list stay put. Rows are measured as they appear, so pass
 * an `estimateSize` close to the real row height. Where nothing scrolls
 * (tests without layout) every row is drawn, unless a `TestViewportProvider`
 * fixes the viewport.
 */
export function InlineVirtualList<ItemT>(
  props: InlineVirtualListProps<ItemT>
): JSX.Element {
  const host: Host = { element: undefined, scroller: null, resolved: false };
  const margin = createScrollMargin(host);
  const testViewport = useTestViewport();
  const virtualizer = createInlineVirtualizer(
    props,
    host,
    margin,
    testViewport
  );
  return (
    <div
      ref={(el) => {
        host.element = el;
      }}
      class="box min-w-0"
      {...componentDataAttrs('InlineVirtualList', props.dataSet)}
    >
      <Show when={props.items.length > 0}>
        <VirtualRows
          virtualizer={virtualizer}
          items={props.items}
          renderItem={props.renderItem}
          panel={props.panel === true}
          panelGroups={props.panelGroups}
          origin={margin}
        />
      </Show>
    </div>
  );
}
