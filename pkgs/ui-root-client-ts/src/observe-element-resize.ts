import { flush } from 'solid-js';

type ResizeObserverHandle = Pick<
  ResizeObserver,
  'observe' | 'unobserve' | 'disconnect'
>;
type FrameScheduler = Pick<
  Window,
  'requestAnimationFrame' | 'cancelAnimationFrame'
>;

export function createFrameResizeObserver(
  view: FrameScheduler,
  apply: (entries: readonly ResizeObserverEntry[]) => void
): ResizeObserverHandle | undefined {
  if (typeof ResizeObserver === 'undefined') return undefined;
  let frame: number | null = null;
  const pending = new Map<Element, ResizeObserverEntry>();
  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) pending.set(entry.target, entry);
    if (frame !== null) return;
    frame = view.requestAnimationFrame(() => {
      frame = null;
      const batch = [...pending.values()];
      pending.clear();
      apply(batch);
    });
  });
  return {
    observe: (element, options) => observer.observe(element, options),
    unobserve: (element) => {
      pending.delete(element);
      observer.unobserve(element);
    },
    disconnect: () => {
      observer.disconnect();
      if (frame !== null) view.cancelAnimationFrame(frame);
      frame = null;
      pending.clear();
    },
  };
}

export function observeElementResize(
  element: Element,
  apply: (entry?: ResizeObserverEntry) => void
): () => void {
  const view = element.ownerDocument.defaultView;
  if (view === null) return () => undefined;
  const observer = createFrameResizeObserver(view, (entries) =>
    apply(entries[0])
  );
  observer?.observe(element);
  return () => observer?.disconnect();
}

type FitReader = () => number | undefined;

const SETTLE_PASSES = 6;

function readAll(readers: ReadonlySet<FitReader>): string {
  const fits = [...readers].map((read) => read());
  flush();
  return fits.join(' ');
}

function settle(readers: ReadonlySet<FitReader>): void {
  let last: string | undefined;
  for (let pass = 0; pass < SETTLE_PASSES; pass++) {
    const fits = readAll(readers);
    if (fits === last) return;
    last = fits;
  }
}

type Settling = {
  readonly readers: Set<FitReader>;
  frame: number | null;
};

const settling = new WeakMap<object, Settling>();

function startSettling(view: FrameScheduler): Settling {
  const started: Settling = { readers: new Set(), frame: null };
  settling.set(view, started);
  queueMicrotask(() => settle(started.readers));
  started.frame = view.requestAnimationFrame(() => {
    settling.delete(view);
    settle(started.readers);
  });
  return started;
}

export function settleBeforePaint(
  view: FrameScheduler,
  read: FitReader
): () => void {
  const current = settling.get(view) ?? startSettling(view);
  current.readers.add(read);
  return () => {
    current.readers.delete(read);
    if (current.readers.size > 0 || current.frame === null) return;
    view.cancelAnimationFrame(current.frame);
    if (settling.get(view) === current) settling.delete(view);
  };
}

const fitting = new WeakMap<object, Set<FitReader>>();

const CHANGES: MutationObserverInit = {
  attributes: true,
  characterData: true,
  childList: true,
  subtree: true,
};

function watchChanges(
  readers: ReadonlySet<FitReader>
): Pick<MutationObserver, 'observe' | 'disconnect'> | undefined {
  if (typeof MutationObserver === 'undefined') return undefined;
  return new MutationObserver(() => settle(readers));
}

export function createFitObserver(
  view: FrameScheduler,
  read: FitReader
): Pick<ResizeObserver, 'observe' | 'disconnect'> | undefined {
  if (typeof ResizeObserver === 'undefined') return undefined;
  const targets = new Set<Element>();
  const readers = fitting.get(view) ?? new Set<FitReader>();
  fitting.set(view, readers);
  readers.add(read);
  let fit: number | undefined;
  let frame: number | null = null;
  const observer = new ResizeObserver(() => {
    if (frame !== null) return;
    settle(readers);
    const next = read();
    if (next === fit) return;
    fit = next;
    observer.disconnect();
    frame = view.requestAnimationFrame(() => {
      frame = null;
      for (const target of targets) observer.observe(target);
    });
  });
  const changes = watchChanges(readers);
  return {
    observe: (element) => {
      targets.add(element);
      changes?.observe(element, CHANGES);
      if (frame === null) observer.observe(element);
    },
    disconnect: () => {
      targets.clear();
      readers.delete(read);
      changes?.disconnect();
      observer.disconnect();
      if (frame !== null) view.cancelAnimationFrame(frame);
      frame = null;
    },
  };
}
