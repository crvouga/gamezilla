import { expect } from 'bun:test';
import type { JourneyHost } from '@libs/runtime-harness-ts/journey-types';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

const CLOCK_CHOICE = 'multiplayer-time-control-';

export type AbortView = {
  commands: boolean;
  started: boolean;
  outcome: string;
};

export function abortRefusedVisible(id: string, view: AbortView): boolean {
  if (id === 'multiplayer-game') return true;
  if (id === 'multiplayer-open-commands') return view.outcome === 'ongoing';
  if (id === 'multiplayer-abort') return view.commands && !view.started;
  if (id === 'multiplayer-resign') return view.commands && view.started;
  if (id === 'multiplayer-dismiss') return view.outcome !== 'ongoing';
  return false;
}

export function unfinishedSetupHost(
  clock: { elapsed: number },
  act: JourneyHost['act']
): JourneyHost {
  return {
    runId: 'recovery-setup',
    now: async () => clock.elapsed,
    elapse: async (milliseconds) => {
      clock.elapsed += milliseconds;
    },
    browser: null,
    showsPuzzleAnswers: false,
    open: async () => {},
    openAndChooseSettings: async () => {
      throw new Error('Unexpected app opening');
    },
    reopenEachScreen: async () => {
      throw new Error('Unexpected screen opening');
    },
    openPeer: async () => {},
    peerDevice: {
      spaceLink: async () => '',
      reopen: async () => {},
      offline: async () => {},
      online: async () => {},
      anotherSignedInDevice: async () => {},
    },
    act,
    actAsGuest: act,
    spaceLink: async () => '',
    openLink: async () => {},
    openGuest: async () => {},
    offline: async () => {},
    online: async () => {},
    reopen: async () => {},
    defer: () => {},
    settle: () => {},
  };
}

type LoadingState = {
  ongoing: boolean;
  commands: boolean;
  hub: boolean;
  selected: string;
  readonly taps: string[];
};

const loadingUnused = (): never => {
  throw new Error('unexpected gesture');
};

function loadingAlwaysVisible(id: string): boolean {
  return (
    id === Handles.statusCurrentUser ||
    id === 'multiplayer-game' ||
    id === 'multiplayer-access-denial'
  );
}

function loadingVisible(state: LoadingState, id: string): boolean {
  if (loadingAlwaysVisible(id)) return true;
  if (id === 'multiplayer-dismiss') return !state.ongoing;
  if (id === 'multiplayer-open-commands') return state.ongoing;
  if (id === 'multiplayer-abort') return state.ongoing && state.commands;
  if (id === Handles.navBack) return !state.ongoing && !state.hub;
  if (id === 'multiplayer-find') return state.hub;
  return false;
}

function loadingTap(state: LoadingState, id: string): void {
  state.taps.push(id);
  if (id === 'multiplayer-open-commands') state.commands = true;
  if (id === Handles.navBack) state.hub = true;
  if (id === 'multiplayer-confirm') {
    state.ongoing = false;
    state.commands = false;
  }
}

function loadingNode(state: LoadingState, id: string): DriverNode {
  return {
    get: loadingUnused,
    attribute: async (name) => {
      if (name === 'aria-pressed')
        return String(id === CLOCK_CHOICE + state.selected.replace('+', '-'));
      return state.ongoing ? 'ongoing' : null;
    },
    tapAt: loadingUnused,
    drag: loadingUnused,
    layout: loadingUnused,
    selectFile: loadingUnused,
    input: loadingUnused,
    clear: loadingUnused,
    key: async (key) => {
      expect(key).toBe('enter');
      if (state.ongoing)
        throw new Error('the previous game still owns the account');
      state.selected = id.slice(CLOCK_CHOICE.length).replace('-', '+');
      state.taps.push(id);
    },
    scroll: loadingUnused,
    wait: async (waitState, options) => {
      expect(waitState).toBe('visible');
      if (id === 'multiplayer-dismiss') return;
      expect(options?.visibleOr).toEqual([
        'game-result-close',
        Handles.navBack,
      ]);
      expect(state.hub || !state.ongoing).toBe(true);
    },
    text: loadingUnused,
    isVisible: async () => loadingVisible(state, id),
    tap: async () => loadingTap(state, id),
    expect: {
      hidden: async () => {},
      text: loadingUnused,
      visible: async () => {
        if (id === 'multiplayer-waiting') state.taps.push('waiting-row-shown');
      },
    },
  };
}

export function loadingScreen(leftover = false): {
  ui: Driver;
  taps: string[];
} {
  const state: LoadingState = {
    ongoing: leftover,
    commands: false,
    hub: false,
    selected: '2+1',
    taps: [],
  };
  const ui: Driver = {
    kind: 'loading-permission',
    launch: loadingUnused,
    close: loadingUnused,
    key: loadingUnused,
    snapshotHtml: async () => '',
    get: (id) => loadingNode(state, id),
  };
  return { ui, taps: state.taps };
}

export async function matchedDuringStop(ongoing: boolean, matched: boolean) {
  const { ui, taps } = loadingScreen(ongoing);
  const get = ui.get.bind(ui);
  let searching = true;
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      isVisible: async () =>
        id === 'multiplayer-stop'
          ? searching
          : id === 'multiplayer-game'
            ? matched
            : node.isVisible(),
      tap: async (options) => {
        if (id === 'multiplayer-stop') {
          searching = false;
          throw new Error('the search control disappeared');
        }
        await node.tap(options);
      },
    };
  };
  return { ui, taps };
}
