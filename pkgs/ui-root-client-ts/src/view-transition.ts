// @io-wall-ok clock platform
import { flush } from 'solid-js';

export type NavigationTransitionKind =
  | 'forward'
  | 'backward'
  | 'tab'
  | 'replace'
  | 'shell'
  | 'none';

export type ActiveViewTransitionKind = 'forward' | 'backward' | 'shell';

export type ViewTransitionMetric = {
  readonly kind: NavigationTransitionKind;
  readonly started: boolean;
  readonly skippedPrevious: boolean;
  readonly updateDurationMs: number;
};

export type ViewTransitionOptions = {
  readonly document?: Document | undefined;
  readonly onMetric?: ((metric: ViewTransitionMetric) => void) | undefined;
};

export type ViewTransitionResult = {
  readonly started: boolean;
  readonly kind: NavigationTransitionKind;
  readonly skippedPrevious: boolean;
};

type ViewTransitionLike = {
  readonly finished?: Promise<unknown> | undefined;
  readonly ready?: Promise<unknown> | undefined;
  readonly updateCallbackDone?: Promise<unknown> | undefined;
  readonly skipTransition?: (() => void) | undefined;
};

type TransitionDocument = Document & {
  startViewTransition: (update: () => void) => ViewTransitionLike | undefined;
};

type TransitionController = {
  generation: number;
  active: ViewTransitionLike | null;
};

const CONTROLLERS = new WeakMap<Document, TransitionController>();

function controllerFor(doc: Document): TransitionController {
  const existing = CONTROLLERS.get(doc);
  if (existing !== undefined) return existing;
  const created: TransitionController = { generation: 0, active: null };
  CONTROLLERS.set(doc, created);
  return created;
}

function nowMs(): number {
  return typeof performance !== 'undefined' &&
    typeof performance.now === 'function'
    ? performance.now()
    : 0;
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

function prefersReducedMotion(doc: Document): boolean {
  const root = doc.documentElement;
  if (
    root.getAttribute('data-reduced-motion') === 'true' ||
    root.querySelector('[data-reduced-motion="true"]') !== null
  ) {
    return true;
  }
  if (doc.defaultView !== null) {
    return doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)')
      .matches;
  }
  if (typeof globalThis.matchMedia === 'function') {
    return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

function isAnimatedKind(
  kind: NavigationTransitionKind
): kind is ActiveViewTransitionKind {
  return kind === 'forward' || kind === 'backward' || kind === 'shell';
}

function silenceRejection(promise: Promise<unknown> | undefined): void {
  if (promise === undefined || typeof promise.catch !== 'function') return;
  void promise.catch(() => undefined);
}

function safeSkip(handle: ViewTransitionLike): boolean {
  if (typeof handle.skipTransition !== 'function') return false;
  try {
    handle.skipTransition();
    return true;
  } catch {
    return false;
  }
}

function clearTransitionAttribute(doc: Document): void {
  delete doc.documentElement.dataset['navTransition'];
}

function interruptActive(doc: Document): boolean {
  const controller = controllerFor(doc);
  const previous = controller.active;
  controller.generation += 1;
  controller.active = null;
  clearTransitionAttribute(doc);
  if (previous === null) return false;
  safeSkip(previous);
  return true;
}

function settleOnFinish(
  doc: Document,
  controller: TransitionController,
  generation: number,
  handle: ViewTransitionLike | undefined
): void {
  if (handle === undefined) {
    if (controller.generation === generation) {
      controller.active = null;
      clearTransitionAttribute(doc);
    }
    return;
  }
  controller.active = handle;
  silenceRejection(handle.ready);
  silenceRejection(handle.updateCallbackDone);
  const finished = handle.finished;
  if (finished === undefined || typeof finished.finally !== 'function') {
    if (controller.generation === generation) {
      controller.active = null;
      clearTransitionAttribute(doc);
    }
    return;
  }
  silenceRejection(finished);
  silenceRejection(
    finished.finally(() => {
      if (controller.generation !== generation) return;
      controller.active = null;
      clearTransitionAttribute(doc);
    })
  );
}

function runInstant(
  kind: NavigationTransitionKind,
  change: () => void,
  doc: Document | undefined,
  onMetric: ((metric: ViewTransitionMetric) => void) | undefined
): ViewTransitionResult {
  const skippedPrevious = doc === undefined ? false : interruptActive(doc);
  const startedAt = nowMs();
  change();
  const updateDurationMs = Math.max(0, nowMs() - startedAt);
  onMetric?.({
    kind,
    started: false,
    skippedPrevious,
    updateDurationMs,
  });
  return { started: false, kind, skippedPrevious };
}

function canAnimate(
  kind: NavigationTransitionKind,
  doc: Document | undefined
): doc is TransitionDocument {
  return (
    isAnimatedKind(kind) &&
    supportsViewTransition(doc) &&
    doc.visibilityState !== 'hidden' &&
    !prefersReducedMotion(doc)
  );
}

function resolveDocument(doc: Document | undefined): Document | undefined {
  if (doc !== undefined) return doc;
  return typeof globalThis.document === 'undefined'
    ? undefined
    : globalThis.document;
}

export function cancelActiveViewTransition(doc?: Document): boolean {
  const target = resolveDocument(doc);
  if (target === undefined) return false;
  return interruptActive(target);
}

export function runViewTransition(
  kind: NavigationTransitionKind,
  change: () => void,
  options?: ViewTransitionOptions
): ViewTransitionResult {
  const doc = resolveDocument(options?.document);
  if (!canAnimate(kind, doc)) {
    return runInstant(kind, change, doc, options?.onMetric);
  }
  const skippedPrevious = interruptActive(doc);
  const controller = controllerFor(doc);
  const generation = controller.generation;
  doc.documentElement.dataset['navTransition'] = kind;
  const state = { ran: false };
  try {
    const handle = doc.startViewTransition(() => {
      state.ran = true;
      const startedAt = nowMs();
      change();
      flush();
      options?.onMetric?.({
        kind,
        started: true,
        skippedPrevious,
        updateDurationMs: Math.max(0, nowMs() - startedAt),
      });
    });
    settleOnFinish(doc, controller, generation, handle);
    return { started: true, kind, skippedPrevious };
  } catch {
    if (controller.generation === generation) {
      controller.active = null;
      clearTransitionAttribute(doc);
    }
    let updateDurationMs = 0;
    if (!state.ran) {
      const startedAt = nowMs();
      change();
      updateDurationMs = Math.max(0, nowMs() - startedAt);
    }
    options?.onMetric?.({
      kind,
      started: false,
      skippedPrevious,
      updateDurationMs,
    });
    return { started: false, kind, skippedPrevious };
  }
}

export function runShellTransition(
  change: () => void,
  options?: ViewTransitionOptions
): ViewTransitionResult {
  return runViewTransition('shell', change, options);
}

export function interruptActiveViewTransition(doc?: Document): boolean {
  return cancelActiveViewTransition(doc);
}
