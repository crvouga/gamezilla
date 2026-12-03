// @io-wall-ok clock timers
export type ScreenOpeningObservation = {
  readonly documentStartedAt: number;
  readonly layoutShift: number;
  readonly moved: readonly string[];
  readonly settled: boolean;
};

const QUIET_MS = 600;
const POLL_MS = 50;

function observeScreenOpening(quietMs: number, pollMs: number): void {
  if (window.top !== window) return;
  const result = {
    documentStartedAt: performance.timeOrigin,
    layoutShift: 0,
    moved: [] as string[],
    settled: false,
  };
  const describe = (node: Node | null): string => {
    if (!(node instanceof Element)) return 'text';
    return (
      node.getAttribute('data-testid') ??
      node.getAttribute('data-component') ??
      node.tagName.toLowerCase()
    );
  };
  new PerformanceObserver((entries) => {
    for (const entry of entries.getEntries()) {
      const shift = entry as PerformanceEntry & {
        readonly value: number;
        readonly hadRecentInput: boolean;
        readonly sources?: readonly { readonly node: Node | null }[];
      };
      if (shift.hadRecentInput) continue;
      result.layoutShift += shift.value;
      for (const source of shift.sources ?? [])
        result.moved.push(describe(source.node));
    }
  }).observe({ type: 'layout-shift', buffered: true });
  let lastChange = performance.now();
  new MutationObserver(() => {
    lastChange = performance.now();
  }).observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  const poll = (): void => {
    const quiet = performance.now() - lastChange >= quietMs;
    const opening = document.querySelector('[data-startup-shell]') !== null;
    if (document.readyState === 'complete' && quiet && !opening)
      result.settled = true;
    else setTimeout(poll, pollMs);
  };
  poll();
  Reflect.set(window, '__observedScreenOpening', () => result);
}

export function screenOpeningObserverScript(): string {
  return `(${observeScreenOpening.toString()})(${QUIET_MS}, ${POLL_MS})`;
}
