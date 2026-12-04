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
  const moved: string[] = [];
  const result = {
    documentStartedAt: performance.timeOrigin,
    layoutShift: 0,
    moved,
    settled: false,
  };
  const describe = (node: unknown): string => {
    if (!(node instanceof Element)) return 'text';
    return (
      node.getAttribute('data-testid') ??
      node.getAttribute('data-component') ??
      node.tagName.toLowerCase()
    );
  };
  const nodeOf = (source: unknown): unknown =>
    typeof source === 'object' && source !== null
      ? Reflect.get(source, 'node')
      : null;
  new PerformanceObserver((entries) => {
    for (const entry of entries.getEntries()) {
      const hadRecentInput: unknown = Reflect.get(entry, 'hadRecentInput');
      if (hadRecentInput) continue;
      const value: unknown = Reflect.get(entry, 'value');
      if (typeof value === 'number') result.layoutShift += value;
      const sources: unknown = Reflect.get(entry, 'sources');
      if (!Array.isArray(sources)) continue;
      for (const source of sources) moved.push(describe(nodeOf(source)));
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
  const isQuietAndLoaded = (): boolean => {
    const quiet = performance.now() - lastChange >= quietMs;
    const opening = document.querySelector('[data-startup-shell]') !== null;
    return document.readyState === 'complete' && quiet && !opening;
  };
  const markSettledIfQuiet = (): boolean => {
    if (!isQuietAndLoaded()) return false;
    result.settled = true;
    return true;
  };
  if (!markSettledIfQuiet()) {
    const settlePoll = setInterval(() => {
      if (markSettledIfQuiet()) clearInterval(settlePoll);
    }, pollMs);
  }
  Reflect.set(window, '__observedScreenOpening', () => result);
}

export function screenOpeningObserverScript(): string {
  return `(${observeScreenOpening.toString()})(${QUIET_MS}, ${POLL_MS})`;
}
