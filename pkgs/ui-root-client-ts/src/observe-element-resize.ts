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

function sizesOf(targets: ReadonlySet<Element>): string {
  return [...targets]
    .map((target) => {
      const { width, height } = target.getBoundingClientRect();
      return `${width}x${height}`;
    })
    .join(' ');
}

export function observeBeforePaint(
  view: FrameScheduler,
  targets: ReadonlySet<Element>,
  settle: () => void
): () => void {
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  let frame: number | null = null;
  let settled = '';
  const watch = (): void => {
    for (const target of targets) observer.observe(target);
  };
  const observer = new ResizeObserver(() => {
    if (sizesOf(targets) === settled) return;
    observer.disconnect();
    settle();
    settled = sizesOf(targets);
    frame ??= view.requestAnimationFrame(() => {
      frame = null;
      watch();
    });
  });
  watch();
  return () => {
    observer.disconnect();
    if (frame !== null) view.cancelAnimationFrame(frame);
  };
}
