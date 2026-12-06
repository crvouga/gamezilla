// @io-wall-ok clock timers platform
export type OpeningControls = {
  readonly settings: string;
  readonly menu: string;
  readonly sound: string;
  readonly spinner: string;
};

type OpeningResult = {
  settingsAtMs: number | null;
  spinnerAtMs: number | null;
  spinnerFrames: number;
  runtimeSettingsVisible: boolean;
  layoutShift: number;
};

type OpeningTarget = { id: string; x: number; y: number };

type OpeningState = {
  readonly controls: OpeningControls;
  readonly result: OpeningResult;
  activated: boolean;
  settingsOnPreviousFrame: boolean;
  runtimeOnPreviousFrame: boolean;
  target: OpeningTarget | null;
};

function testIdSelector(id: string): string {
  return `[data-testid="${id}"]`;
}

function findExposed(selector: string, interactive = true) {
  function visibleCenter(node: Element) {
    if (
      !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    )
      return null;
    const rect = node.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (
      !rect.width ||
      !rect.height ||
      rect.right <= 0 ||
      rect.bottom <= 0 ||
      rect.left >= innerWidth ||
      rect.top >= innerHeight
    )
      return null;
    return { x, y };
  }

  for (const node of document.querySelectorAll(selector)) {
    const point = visibleCenter(node);
    if (
      point &&
      (!interactive ||
        node.contains(document.elementFromPoint(point.x, point.y)))
    )
      return { node, point };
  }
  return null;
}

type ShiftEntry = PerformanceEntry & {
  readonly value: number;
  readonly hadRecentInput: boolean;
  readonly sources: readonly {
    readonly node: Element | null;
    readonly previousRect: DOMRectReadOnly;
    readonly currentRect: DOMRectReadOnly;
  }[];
};

function isShiftEntry(entry: PerformanceEntry): entry is ShiftEntry {
  return (
    'value' in entry &&
    typeof entry.value === 'number' &&
    'hadRecentInput' in entry &&
    typeof entry.hadRecentInput === 'boolean' &&
    'sources' in entry &&
    Array.isArray(entry.sources)
  );
}

function describeShift(shift: ShiftEntry): unknown {
  const box = (rect: DOMRectReadOnly) =>
    [rect.x, rect.y, rect.width, rect.height].map(Math.round);
  return {
    value: shift.value,
    atMs: Math.round(shift.startTime),
    sources: shift.sources.map((source) => ({
      node: source.node
        ? `${source.node.tagName.toLowerCase()}#${source.node.getAttribute('data-testid') ?? source.node.getAttribute('data-component') ?? source.node.className}`
        : null,
      from: box(source.previousRect),
      to: box(source.currentRect),
    })),
  };
}

function trackSettingsActivation(state: OpeningState): void {
  document.addEventListener(
    'click',
    (event) => {
      if (
        event.isTrusted &&
        event.target instanceof Element &&
        event.target.closest(testIdSelector(state.controls.settings))
      )
        state.activated = true;
    },
    true
  );
}

function observeLayoutShifts(result: OpeningResult, shifts: unknown[]): void {
  new PerformanceObserver((entries) => {
    for (const entry of entries.getEntries()) {
      if (!isShiftEntry(entry) || entry.hadRecentInput) continue;
      result.layoutShift += entry.value;
      shifts.push(describeShift(entry));
    }
  }).observe({ type: 'layout-shift', buffered: true });
}

function sampleSpinner(state: OpeningState, now: number): void {
  if (!findExposed(state.controls.spinner, false)) return;
  state.result.spinnerFrames++;
  state.result.spinnerAtMs ??= now;
}

function sampleSettings(state: OpeningState, now: number): void {
  const settings = findExposed(testIdSelector(state.controls.sound));
  const arrived =
    state.activated && location.pathname === '/more' && settings !== null;
  if (arrived && state.settingsOnPreviousFrame)
    state.result.settingsAtMs ??= now;
  state.settingsOnPreviousFrame = arrived;
  const runtime =
    arrived &&
    !settings.node.closest('[data-startup-shell]') &&
    !document.querySelector('[data-startup-shell]');
  state.result.runtimeSettingsVisible = runtime && state.runtimeOnPreviousFrame;
  state.runtimeOnPreviousFrame = runtime;
}

function findOpeningTarget(controls: OpeningControls): OpeningTarget | null {
  for (const id of [controls.settings, controls.menu]) {
    const control = findExposed(testIdSelector(id));
    if (control && control.node.getAttribute('aria-expanded') !== 'true')
      return { id, ...control.point };
  }
  return null;
}

function sampleTarget(state: OpeningState): void {
  state.target = null;
  if (
    state.activated ||
    performance.getEntriesByName('first-contentful-paint', 'paint').length === 0
  )
    return;
  state.target = findOpeningTarget(state.controls);
}

function sampleOpeningFrame(state: OpeningState): void {
  const now = performance.now();
  sampleSpinner(state, now);
  sampleSettings(state, now);
  sampleTarget(state);
}

function nextAnimationFrame(): Promise<void> {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

async function runOpeningSampler(state: OpeningState): Promise<void> {
  const maxFrames = 216_000;
  for (let frame = 0; frame < maxFrames; frame++) {
    await nextAnimationFrame();
    sampleOpeningFrame(state);
    if (state.result.runtimeSettingsVisible) return;
  }
}

function observeOpening(controls: OpeningControls): void {
  if (window.top !== window) return;
  const state: OpeningState = {
    controls,
    result: {
      settingsAtMs: null,
      spinnerAtMs: null,
      spinnerFrames: 0,
      runtimeSettingsVisible: false,
      layoutShift: 0,
    },
    activated: false,
    settingsOnPreviousFrame: false,
    runtimeOnPreviousFrame: false,
    target: null,
  };
  const shifts: unknown[] = [];
  Reflect.set(window, '__openingShifts', shifts);
  trackSettingsActivation(state);
  observeLayoutShifts(state.result, shifts);
  Reflect.set(window, '__observedAppOpening', () => ({
    target: state.target,
    result: state.result,
  }));
  void runOpeningSampler(state);
}

function markOpening(): void {
  const marks: Record<string, number> = {};
  Reflect.set(window, '__openingMarks', marks);
  let seen = false;
  const watch = new MutationObserver(() => {
    if (document.querySelector('[data-startup-shell]')) {
      seen = true;
      return;
    }
    if (!seen) return;
    marks['shellGoneAtMs'] = performance.now();
    watch.disconnect();
  });
  watch.observe(document, { childList: true, subtree: true });
}

const INJECTED_IN_PAGE = [
  testIdSelector,
  findExposed,
  isShiftEntry,
  describeShift,
  trackSettingsActivation,
  observeLayoutShifts,
  sampleSpinner,
  sampleSettings,
  findOpeningTarget,
  sampleTarget,
  sampleOpeningFrame,
  nextAnimationFrame,
  runOpeningSampler,
];

export function openingObserverScript(controls: OpeningControls): string {
  const helpers = INJECTED_IN_PAGE.map((helper) => helper.toString()).join(
    '\n'
  );
  return `(() => {\n${helpers}\n(${observeOpening.toString()})(${JSON.stringify(controls)});\n})();(${markOpening.toString()})()`;
}
