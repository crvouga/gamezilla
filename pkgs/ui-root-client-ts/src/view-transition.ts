// @io-wall-ok clock platform
import { flush } from 'solid-js';

export type NavigationTransitionDirection = 'forward' | 'back';

export type ViewTransitionHandle = {
  readonly finished?: Promise<unknown> | undefined;
  readonly ready?: Promise<unknown> | undefined;
  readonly skipTransition?: (() => void) | undefined;
};

type TransitionDocument = Document & {
  startViewTransition: (update: () => void) => unknown;
};

export type NavigationTransitionMetrics = {
  readonly direction: NavigationTransitionDirection;
  readonly commitMs: number;
};

export type NavigationTransitionOptions = {
  readonly onCommit?:
    | ((metrics: NavigationTransitionMetrics) => void)
    | undefined;
};

const transitionState: { active: ViewTransitionHandle | null } = {
  active: null,
};

function nowMs(): number {
  return typeof performance !== 'undefined' &&
    typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function supportsViewTransition(
  doc: Document | undefined
): doc is TransitionDocument {
  return (
    doc !== undefined &&
    'startViewTransition' in doc &&
    typeof doc.startViewTransition === 'function'
  );
}

function isViewTransitionHandle(value: unknown): value is ViewTransitionHandle {
  return typeof value === 'object' && value !== null;
}

export function isReducedMotionActive(doc?: Document): boolean {
  if (
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return true;
  }
  const targetDoc =
    doc ?? (typeof document === 'undefined' ? undefined : document);
  if (targetDoc === undefined) return false;
  const root = targetDoc.documentElement;
  if (root.dataset['reducedMotion'] === 'true') return true;
  return root.querySelector('[data-reduced-motion="true"]') !== null;
}

function clearTransitionAttribute(doc: Document | undefined): void {
  if (doc === undefined) return;
  delete doc.documentElement.dataset['navTransition'];
}

/**
 * Immediately interrupts any in-flight view transition so rapid navigation
 * never blocks or leaves stale transition state behind.
 */
export function interruptActiveViewTransition(): void {
  const current = transitionState.active;
  transitionState.active = null;
  if (current !== null && typeof current.skipTransition === 'function') {
    current.skipTransition();
  }
  clearTransitionAttribute(globalThis.document);
}

function startTrackedTransition(
  doc: TransitionDocument,
  direction: NavigationTransitionDirection | null,
  update: () => void
): void {
  interruptActiveViewTransition();
  if (direction !== null) {
    doc.documentElement.dataset['navTransition'] = direction;
  }
  let handle: ViewTransitionHandle | null = null;
  try {
    const result = doc.startViewTransition(() => {
      update();
      flush();
    });
    if (isViewTransitionHandle(result)) {
      handle = result;
      transitionState.active = handle;
      const finished = handle.finished;
      if (finished !== undefined && typeof finished.finally === 'function') {
        void finished
          .catch(() => undefined)
          .finally(() => {
            if (transitionState.active === handle) {
              transitionState.active = null;
              clearTransitionAttribute(doc);
            }
          });
      } else {
        transitionState.active = null;
        clearTransitionAttribute(doc);
      }
    } else {
      clearTransitionAttribute(doc);
    }
  } catch {
    transitionState.active = null;
    clearTransitionAttribute(doc);
    update();
  }
}

/**
 * Runs a native-style forward or backward navigation transition using the
 * browser View Transition API, falling back to an instant synchronous update
 * when unsupported, hidden, or reduced-motion is enabled.
 */
export function runNavigationTransition(
  direction: NavigationTransitionDirection,
  update: () => void,
  options?: NavigationTransitionOptions
): void {
  const startedAt = nowMs();
  const commit = (): void => {
    update();
    options?.onCommit?.({
      direction,
      commitMs: nowMs() - startedAt,
    });
  };
  const doc = globalThis.document;
  if (
    !supportsViewTransition(doc) ||
    doc.visibilityState === 'hidden' ||
    isReducedMotionActive(doc)
  ) {
    interruptActiveViewTransition();
    commit();
    return;
  }
  startTrackedTransition(doc, direction, commit);
}

/**
 * Runs a shell-level view transition (e.g. minimizing a live space into its
 * pill) through the same centralized View Transition API owner.
 */
export function runShellTransition(change: () => void): void {
  const doc = globalThis.document;
  if (
    !supportsViewTransition(doc) ||
    doc.visibilityState === 'hidden' ||
    isReducedMotionActive(doc)
  ) {
    interruptActiveViewTransition();
    change();
    return;
  }
  startTrackedTransition(doc, null, change);
}
