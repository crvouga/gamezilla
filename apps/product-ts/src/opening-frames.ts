// @io-wall-ok clock timers platform
export type OpeningControls = {
  readonly settings: string;
  readonly menu: string;
  readonly sound: string;
  readonly spinner: string;
};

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

function observeOpening(
  controls: OpeningControls,
  exposed: typeof findExposed,
  describe: typeof describeShift
): void {
  if (window.top !== window) return;
  const selector = (id: string) => `[data-testid="${id}"]`;
  let activated = false;
  document.addEventListener(
    'click',
    (event) => {
      if (
        event.isTrusted &&
        event.target instanceof Element &&
        event.target.closest(selector(controls.settings))
      )
        activated = true;
    },
    true
  );
  const result: {
    settingsAtMs: number | null;
    spinnerAtMs: number | null;
    spinnerFrames: number;
    runtimeSettingsVisible: boolean;
    layoutShift: number;
  } = {
    settingsAtMs: null,
    spinnerAtMs: null,
    spinnerFrames: 0,
    runtimeSettingsVisible: false,
    layoutShift: 0,
  };
  const shifts: unknown[] = [];
  Reflect.set(window, '__openingShifts', shifts);
  new PerformanceObserver((entries) => {
    for (const entry of entries.getEntries()) {
      const shift = entry as ShiftEntry;
      if (shift.hadRecentInput) continue;
      result.layoutShift += shift.value;
      shifts.push(describe(shift));
    }
  }).observe({ type: 'layout-shift', buffered: true });
  let settingsOnPreviousFrame = false;
  let runtimeOnPreviousFrame = false;
  let target: { id: string; x: number; y: number } | null = null;
  function sample() {
    const now = performance.now();
    if (exposed(controls.spinner, false)) {
      result.spinnerFrames++;
      result.spinnerAtMs ??= now;
    }
    const settings = exposed(selector(controls.sound));
    const arrived =
      activated && location.pathname === '/more' && settings !== null;
    if (arrived && settingsOnPreviousFrame) result.settingsAtMs ??= now;
    settingsOnPreviousFrame = arrived;
    const runtime =
      arrived &&
      !settings.node.closest('[data-startup-shell]') &&
      !document.querySelector('[data-startup-shell]');
    result.runtimeSettingsVisible = runtime && runtimeOnPreviousFrame;
    runtimeOnPreviousFrame = runtime;
    target = null;
    if (
      !activated &&
      performance.getEntriesByName('first-contentful-paint', 'paint').length > 0
    ) {
      for (const id of [controls.settings, controls.menu]) {
        const control = exposed(selector(id));
        if (control) {
          target = { id, ...control.point };
          break;
        }
      }
    }
    if (!result.runtimeSettingsVisible) requestAnimationFrame(sample);
  }
  Reflect.set(window, '__observedAppOpening', () => ({ target, result }));
  requestAnimationFrame(sample);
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

export function openingObserverScript(controls: OpeningControls): string {
  return `(${observeOpening.toString()})(${JSON.stringify(controls)}, ${findExposed.toString()}, ${describeShift.toString()});(${markOpening.toString()})()`;
}
