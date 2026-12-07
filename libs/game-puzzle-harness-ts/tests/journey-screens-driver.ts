import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

type TextOptions = { readonly exact?: boolean } | undefined;

export type JourneyScreens = {
  readonly start: string;
  readonly screens: Readonly<Record<string, readonly string[]>>;
  readonly leads: Readonly<Record<string, string>>;
  readonly scrolls?: Readonly<Record<string, string>>;
  readonly arrives?: Readonly<Record<string, string>>;
  readonly attribute?: (id: string, name: string) => string | null;
  readonly enabledArrives?: Readonly<Record<string, string>>;
  readonly textArrives?: Readonly<Record<string, string>>;
  readonly expectText?: (
    at: { readonly id: string; readonly screen: string },
    value: string,
    options: TextOptions
  ) => void;
};

type ScreenState = { current: string; readonly taps: string[] };

const unused = (): never => {
  throw new Error('Unexpected driver operation');
};

function shownOn(
  model: JourneyScreens,
  state: ScreenState,
  id: string
): boolean {
  return id === 'nav-back' || (model.screens[state.current] ?? []).includes(id);
}

function requireVisible(
  model: JourneyScreens,
  state: ScreenState,
  id: string
): void {
  if (!shownOn(model, state, id))
    throw new Error(`${id} is unavailable on ${state.current}`);
}

function settle(model: JourneyScreens, state: ScreenState): void {
  state.current = model.arrives?.[state.current] ?? state.current;
}

function tapNode(model: JourneyScreens, state: ScreenState, id: string) {
  return async (): Promise<void> => {
    requireVisible(model, state, id);
    const next = model.leads[`${state.current}:${id}`];
    if (next === undefined)
      throw new Error(`${id} leads nowhere from ${state.current}`);
    state.taps.push(id);
    state.current = next;
  };
}

function textNode(model: JourneyScreens, state: ScreenState, id: string) {
  return async (value: string, options: TextOptions): Promise<void> => {
    requireVisible(model, state, id);
    model.expectText?.({ id, screen: state.current }, value, options);
    state.current =
      model.textArrives?.[`${state.current}:${id}`] ?? state.current;
  };
}

function driverNode(
  model: JourneyScreens,
  state: ScreenState,
  id: string
): DriverNode {
  return {
    get: unused,
    tapAt: unused,
    drag: unused,
    layout: unused,
    selectFile: unused,
    input: unused,
    clear: unused,
    key: unused,
    scroll: async (direction) => {
      requireVisible(model, state, id);
      const next = model.scrolls?.[`${state.current}:${id}:${direction}`];
      if (next === undefined) throw new Error(`Unexpected scroll on ${id}`);
      state.current = next;
    },
    text: unused,
    attribute: async (name) => model.attribute?.(id, name) ?? null,
    isVisible: async () => shownOn(model, state, id),
    wait: async (condition, options) => {
      settle(model, state);
      if (condition === 'enabled')
        state.current =
          model.enabledArrives?.[`${state.current}:${id}`] ?? state.current;
      if (options?.visibleOr?.some((other) => shownOn(model, state, other)))
        return;
      if (condition === 'hidden' && !shownOn(model, state, id)) return;
      requireVisible(model, state, id);
    },
    tap: tapNode(model, state, id),
    expect: {
      visible: async () => {
        settle(model, state);
        requireVisible(model, state, id);
      },
      hidden: async () => {
        if (shownOn(model, state, id))
          throw new Error(`${id} is still visible`);
      },
      text: textNode(model, state, id),
    },
  };
}

export function journeyScreensDriver(model: JourneyScreens) {
  const state: ScreenState = { current: model.start, taps: [] };
  const ui: Driver = {
    kind: 'script',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: unused,
    get: (id) => driverNode(model, state, id),
  };
  return { ui, taps: state.taps, screen: () => state.current };
}
