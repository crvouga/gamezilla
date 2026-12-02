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

type Exposed = ReturnType<typeof findExposed>;

type OpeningTarget = { id: string; x: number; y: number };

type OpeningResult = {
  settingsAtMs: number | null;
  spinnerAtMs: number | null;
  spinnerFrames: number;
  runtimeSettingsVisible: boolean;
  layoutShift: number;
};

type OpeningState = {
  readonly result: OpeningResult;
  settingsOnPreviousFrame: boolean;
  runtimeOnPreviousFrame: boolean;
  target: OpeningTarget | null;
};

type OpeningSampler = {
  readonly controls: OpeningControls;
  readonly exposed: typeof findExposed;
  readonly activated: () => boolean;
  readonly state: OpeningState;
};

function openingSelector(id: string): string {
  return `[data-testid="${id}"]`;
}

function isLayoutShift(entry: PerformanceEntry): entry is PerformanceEntry & {
  readonly value: number;
  readonly hadRecentInput: boolean;
} {
  return (
    'value' in entry &&
    typeof entry.value === 'number' &&
    'hadRecentInput' in entry &&
    typeof entry.hadRecentInput === 'boolean'
  );
}

function observeLayoutShift(result: OpeningResult): void {
  new PerformanceObserver((entries) => {
    for (const entry of entries.getEntries()) {
      if (isLayoutShift(entry) && !entry.hadRecentInput)
        result.layoutShift += entry.value;
    }
  }).observe({ type: 'layout-shift', buffered: true });
}

function trackSettingsActivation(controls: OpeningControls): () => boolean {
  let activated = false;
  document.addEventListener(
    'click',
    (event) => {
      if (
        event.isTrusted &&
        event.target instanceof Element &&
        event.target.closest(openingSelector(controls.settings))
      )
        activated = true;
    },
    true
  );
  return () => activated;
}

function sampleSpinner(sampler: OpeningSampler, now: number): void {
  if (!sampler.exposed(sampler.controls.spinner, false)) return;
  sampler.state.result.spinnerFrames++;
  sampler.state.result.spinnerAtMs ??= now;
}

function sampleArrival(
  sampler: OpeningSampler,
  now: number
): { readonly arrived: boolean; readonly settings: Exposed } {
  const { state } = sampler;
  const settings = sampler.exposed(openingSelector(sampler.controls.sound));
  const arrived =
    sampler.activated() && location.pathname === '/more' && settings !== null;
  if (arrived && state.settingsOnPreviousFrame)
    state.result.settingsAtMs ??= now;
  state.settingsOnPreviousFrame = arrived;
  return { arrived, settings };
}

function sampleRuntime(
  sampler: OpeningSampler,
  arrived: boolean,
  settings: Exposed
): void {
  const { state } = sampler;
  const runtime =
    arrived &&
    settings !== null &&
    !settings.node.closest('[data-startup-shell]') &&
    !document.querySelector('[data-startup-shell]');
  state.result.runtimeSettingsVisible = runtime && state.runtimeOnPreviousFrame;
  state.runtimeOnPreviousFrame = runtime;
}

function sampleTarget(sampler: OpeningSampler): void {
  const { controls, exposed, state } = sampler;
  state.target = null;
  if (
    sampler.activated() ||
    performance.getEntriesByName('first-contentful-paint', 'paint').length === 0
  )
    return;
  for (const id of [controls.settings, controls.menu]) {
    const control = exposed(openingSelector(id));
    if (control) {
      state.target = { id, ...control.point };
      return;
    }
  }
}

function sampleFrame(sampler: OpeningSampler): void {
  const now = performance.now();
  sampleSpinner(sampler, now);
  const { arrived, settings } = sampleArrival(sampler, now);
  sampleRuntime(sampler, arrived, settings);
  sampleTarget(sampler);
}

function nextAnimationFrame(): Promise<number> {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

async function sampleFrames(sampler: OpeningSampler): Promise<void> {
  const frameLimit = 36_000;
  for (let frame = 0; frame < frameLimit; frame++) {
    await nextAnimationFrame();
    sampleFrame(sampler);
    if (sampler.state.result.runtimeSettingsVisible) return;
  }
}

function observeOpening(controls: OpeningControls): void {
  if (window.top !== window) return;
  const state: OpeningState = {
    result: {
      settingsAtMs: null,
      spinnerAtMs: null,
      spinnerFrames: 0,
      runtimeSettingsVisible: false,
      layoutShift: 0,
    },
    settingsOnPreviousFrame: false,
    runtimeOnPreviousFrame: false,
    target: null,
  };
  const sampler: OpeningSampler = {
    controls,
    exposed: findExposed,
    activated: trackSettingsActivation(controls),
    state,
  };
  observeLayoutShift(state.result);
  Reflect.set(window, '__observedAppOpening', () => ({
    target: state.target,
    result: state.result,
  }));
  void sampleFrames(sampler);
}

const OPENING_OBSERVER_FUNCTIONS = [
  findExposed,
  openingSelector,
  isLayoutShift,
  observeLayoutShift,
  trackSettingsActivation,
  sampleSpinner,
  sampleArrival,
  sampleRuntime,
  sampleTarget,
  sampleFrame,
  nextAnimationFrame,
  sampleFrames,
  observeOpening,
];

export function openingObserverScript(controls: OpeningControls): string {
  const definitions = OPENING_OBSERVER_FUNCTIONS.map((fn) =>
    fn.toString()
  ).join('\n');
  return `(() => {
${definitions}
return observeOpening(${JSON.stringify(controls)});
})()`;
}
