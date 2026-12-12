import type { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';
import type { Timers } from '@pkgs/clock-shared-ts/types';

export const DOM_ELEMENT_BUDGET = 5_000;

export const DOM_SIZE_SAMPLE_MS = 2_000;

export type DomSizePage = {
  readonly countElements: () => number;
  readonly isVisible: () => boolean;
};

export type DomSizeTimers = Pick<Timers, 'setInterval' | 'clearInterval'>;

function browserPage(): DomSizePage | null {
  if (typeof document === 'undefined') return null;
  return {
    countElements: () => document.getElementsByTagName('*').length,
    isVisible: () => document.visibilityState === 'visible',
  };
}

export function assertDomSizeBudget(
  elements: number,
  budget: number = DOM_ELEMENT_BUDGET
): void {
  const check: Assert = hotAssert();
  if (!check.isEnabled()) return;
  check.ok(
    elements <= budget,
    'Document DOM size exceeded budget: virtualize or page the long list on this screen',
    { elements, budget }
  );
}

export function installDomSizeAssertion(
  timers: DomSizeTimers,
  page: DomSizePage | null = browserPage(),
  budget: number = DOM_ELEMENT_BUDGET
): () => void {
  if (page === null || !hotAssert().isEnabled()) return () => undefined;
  let handle: unknown = null;
  const stop = (): void => {
    if (handle === null) return;
    timers.clearInterval(handle);
    handle = null;
  };
  handle = timers.setInterval(() => {
    if (!page.isVisible()) return;
    const elements = page.countElements();
    if (elements <= budget) return;
    stop();
    assertDomSizeBudget(elements, budget);
  }, DOM_SIZE_SAMPLE_MS);
  return stop;
}
