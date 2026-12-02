import { expect, test } from 'bun:test';
import { endActiveSpace } from '@libs/runtime-harness-ts/journey-gestures';
import type { JourneyHost } from '@libs/runtime-harness-ts/journey-types';
import {
  establishMultiplayerSearch,
  expectSharedMultiplayerGame,
  openMultiplayerJourney,
  prepareUnfinishedMultiplayerGame,
  startMultiplayerSearch,
} from '@libs/runtime-harness-ts/multiplayer-journey';
import {
  endMultiplayerSpace,
  retirePreviousMultiplayer,
} from '@libs/runtime-harness-ts/multiplayer-search-recovery';
import { openMultiplayerFind } from '@libs/runtime-harness-ts/multiplayer-time-control-gesture';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

const CLOCK_CHOICE = 'multiplayer-time-control-';

type AbortView = { commands: boolean; started: boolean; outcome: string };

function abortRefusedVisible(id: string, view: AbortView): boolean {
  if (id === 'multiplayer-game') return true;
  if (id === 'multiplayer-open-commands') return view.outcome === 'ongoing';
  if (id === 'multiplayer-abort') return view.commands && !view.started;
  if (id === 'multiplayer-resign') return view.commands && view.started;
  if (id === 'multiplayer-dismiss') return view.outcome !== 'ongoing';
  return false;
}

function unfinishedSetupHost(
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
  if (id === 'multiplayer-open-find') return !state.ongoing && !state.hub;
  if (id === 'multiplayer-find') return state.hub;
  return false;
}

function loadingTap(state: LoadingState, id: string): void {
  state.taps.push(id);
  if (id === 'multiplayer-open-commands') state.commands = true;
  if (id === 'multiplayer-open-find') state.hub = true;
  if (id === 'multiplayer-confirm') {
    state.ongoing = false;
    state.commands = false;
  }
}

function loadingNode(state: LoadingState, id: string): DriverNode {
  return {
    get: loadingUnused,
    attribute: async (name) => {
      if (name === 'data-time-control') return state.selected;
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
        'multiplayer-open-find',
        'game-result-overlay-details',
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

function loadingScreen(leftover = false): { ui: Driver; taps: string[] } {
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

test('a loading permission surface does not count as a completed search', async () => {
  // regression: multiplayer-search-transient-denial
  const { ui, taps } = loadingScreen();
  await startMultiplayerSearch('5+0')(ui);
  expect(taps).toEqual([
    'multiplayer-open-find',
    'multiplayer-open-time-control',
    'multiplayer-time-control-5-0',
    'multiplayer-find',
  ]);
});

test('a chess journey leaves Connect Four choices before finding an opponent', async () => {
  // regression: chess-journey-inherits-other-game-choice
  const { ui, taps } = loadingScreen();
  const get = ui.get.bind(ui);
  let choices = true;
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      isVisible: async () => {
        if (id === 'game-choice-multiplayer' || id === Handles.navBack)
          return choices;
        if (id === 'game-menu-chess') return !choices;
        return node.isVisible();
      },
      tap: async () => {
        taps.push(id);
        if (id === Handles.navBack) choices = false;
        if (id === 'game-menu-chess') choices = true;
      },
    };
  };
  await openMultiplayerJourney(ui);
  expect(taps).toEqual([
    Handles.navBack,
    'game-menu-chess',
    'game-choice-multiplayer',
  ]);
});

// regression: live-multiplayer-leftover-game
test('a monitor left in an unfinished game retires it before finding a new opponent', async () => {
  const { ui, taps } = loadingScreen(true);
  await startMultiplayerSearch('5+0')(ui);
  expect(taps).toEqual([
    'multiplayer-open-commands',
    'multiplayer-abort',
    'multiplayer-confirm',
    'multiplayer-dismiss',
    'multiplayer-open-find',
    'multiplayer-open-time-control',
    'multiplayer-time-control-5-0',
    'multiplayer-find',
  ]);
});

// regression: multiplayer-given-search-not-landed
test('a pre-existing search waits for its accepted waiting row before the next person searches', async () => {
  const { ui, taps } = loadingScreen();
  await establishMultiplayerSearch('5+0')(ui);
  expect(taps).toEqual([
    'multiplayer-open-find',
    'multiplayer-open-time-control',
    'multiplayer-time-control-5-0',
    'multiplayer-find',
    'waiting-row-shown',
  ]);
});

// regression: multiplayer-shared-game-was-finished
test('the same completed board on both devices is not a newly matched game', async () => {
  const { ui } = loadingScreen();
  ui.snapshotHtml = async () =>
    '<div data-testid="multiplayer-game" data-game-id="last-match" data-outcome="white"></div>';
  const get = ui.get.bind(ui);
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      expect: {
        ...node.expect,
        visible: async () => {
          if (id === 'multiplayer-open-commands')
            throw new Error('there is no ongoing game');
        },
      },
    };
  };
  const act = async (_name: string, gestures: (ui: Driver) => Promise<void>) =>
    gestures(ui);
  await expect(
    expectSharedMultiplayerGame(
      { act, actAsGuest: act, now: async () => 0 },
      5000
    )
  ).rejects.toThrow('no ongoing game');
});

// regression: battleship-observation-hides-private-setup
test('reading the shared Battleship board leaves each fleet setup open', async () => {
  const { ui, taps } = loadingScreen();
  ui.snapshotHtml = async () =>
    '<div data-testid="multiplayer-game" data-game-id="fleet" data-outcome="ongoing"></div>';
  const act = async (
    _name: string,
    gestures: (driver: Driver) => Promise<void>
  ) => gestures(ui);
  await expectSharedMultiplayerGame(
    { act, actAsGuest: act, now: async () => 0 },
    5000
  );
  expect(taps).toEqual([]);
});

// regression: pong-rematch-finishes-during-cleanup
test('an ongoing rematch can reach its score target as cleanup opens commands', async () => {
  const { ui } = loadingScreen(true);
  const get = ui.get.bind(ui);
  let outcome = 'ongoing';
  ui.get = (id) => ({
    ...get(id),
    attribute: async () => outcome,
    tap: async () => {
      expect(id).toBe('multiplayer-open-commands');
      outcome = 'black';
      throw new Error('the element is gone');
    },
  });
  await retirePreviousMultiplayer(ui);
  expect(outcome).toBe('black');
});

// regression: pong-rematch-abort-refused-after-play-began
test('cleanup resigns a game whose Abort was refused because play began', async () => {
  const taps: string[] = [];
  const view: AbortView = {
    started: false,
    commands: false,
    outcome: 'ongoing',
  };
  let dialog: string | null = null;
  const { ui } = loadingScreen(true);
  const get = ui.get.bind(ui);
  ui.get = (id) => ({
    ...get(id),
    attribute: async () => view.outcome,
    isVisible: async () => abortRefusedVisible(id, view),
    expect: {
      ...get(id).expect,
      visible: async () => {
        if (!(id === 'multiplayer-abort' && view.commands && !view.started))
          throw new Error(`${id} is not visible`);
      },
    },
    wait: async () => {},
    tap: async () => {
      taps.push(id);
      if (id === 'multiplayer-open-commands') view.commands = true;
      if (id === 'multiplayer-abort' || id === 'multiplayer-resign')
        dialog = id;
      if (id === 'multiplayer-cancel') dialog = null;
      if (id === 'multiplayer-confirm') {
        view.started = true;
        if (dialog === 'multiplayer-resign') view.outcome = 'white';
      }
    },
  });
  await retirePreviousMultiplayer(ui);
  expect(view.outcome).toBe('white');
  expect(taps).toEqual([
    'multiplayer-open-commands',
    'multiplayer-abort',
    'multiplayer-confirm',
    'multiplayer-cancel',
    'multiplayer-resign',
    'multiplayer-confirm',
    'multiplayer-dismiss',
  ]);
});

// regression: multiplayer-recovery-given-inherits-pairing-deadline
test('recovery setup can establish its unfinished game beyond the separate timed pairing assertion', async () => {
  const { ui } = loadingScreen();
  ui.snapshotHtml = async () =>
    '<div data-testid="multiplayer-game" data-game-id="fresh-game" data-outcome="ongoing"></div>';
  const get = ui.get.bind(ui);
  const moves: string[] = [];
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      text: async () => 'White',
      layout: async () => ({ x: 0, y: 0, width: 400, height: 400 }),
      tapAt: async () => {},
      expect: {
        ...node.expect,
        text: async (value) => {
          moves.push(value);
        },
      },
    };
  };
  const clock = { elapsed: 0 };
  const act: JourneyHost['act'] = async (name, gestures) => {
    await gestures(ui);
    if (name === 'observeMultiplayerGame') clock.elapsed += 6000;
  };
  await prepareUnfinishedMultiplayerGame(unfinishedSetupHost(clock, act));
  expect(moves).toEqual(['e4', 'e4', 'e5']);
  expect(clock.elapsed).toBe(12000);
});

// regression: failed-multiplayer-journey-leaves-search
test('cleanup stops a waiting search before ending its space', async () => {
  const { ui, taps } = loadingScreen();
  let waiting = true;
  const get = ui.get.bind(ui);
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      isVisible: async () =>
        id === 'multiplayer-stop' ? waiting : id === Handles.spaceEnd,
      tap: async (options) => {
        if (id === 'multiplayer-stop') waiting = false;
        await node.tap(options);
      },
    };
  };
  await endMultiplayerSpace(ui);
  expect(waiting).toBe(false);
  expect(taps).toEqual([
    'multiplayer-stop',
    Handles.spaceEnd,
    Handles.spaceEndConfirm,
    Handles.spaceMutationDismiss,
  ]);
});

// regression: quoridor-result-blocks-space-cleanup
// regression: connect-four-result-blocks-space-cleanup
test.each([endActiveSpace, endMultiplayerSpace])(
  'the completed game releases the space menu after closing its result',
  async (endSpace) => {
    const { ui, taps } = loadingScreen();
    let dialog = true;
    const get = ui.get.bind(ui);
    ui.get = (id) => ({
      ...get(id),
      isVisible: async () =>
        id === 'game-result-close'
          ? dialog
          : id === Handles.spaceEnd && !dialog,
      tap: async () => {
        if (id === 'game-result-close') dialog = false;
        await get(id).tap();
      },
    });
    await endSpace(ui);
    expect(taps).toEqual([
      'game-result-close',
      Handles.spaceEnd,
      Handles.spaceEndConfirm,
      Handles.spaceMutationDismiss,
    ]);
  }
);

// regression: connect-four-result-intercepts-end-space
test('a result that covers End space after cleanup starts can still be dismissed', async () => {
  const { ui, taps } = loadingScreen();
  const get = ui.get.bind(ui);
  let dialog = false;
  let intercepted = false;
  ui.get = (id) => ({
    ...get(id),
    isVisible: async () =>
      id === Handles.spaceEnd || (id === 'game-result-close' && dialog),
    tap: async () => {
      if (id === Handles.spaceEnd && !intercepted) {
        intercepted = true;
        dialog = true;
        throw new Error('End space is covered by the game result');
      }
      if (id === 'game-result-close') dialog = false;
      expect(dialog).toBe(false);
      await get(id).tap();
    },
  });
  await endMultiplayerSpace(ui);
  expect(taps).toEqual([
    'game-result-close',
    Handles.spaceEnd,
    Handles.spaceEndConfirm,
    Handles.spaceMutationDismiss,
  ]);
});

test('an End space failure with no game result keeps its original error', async () => {
  const { ui } = loadingScreen();
  const get = ui.get.bind(ui);
  const failure = new Error('End space is disabled');
  ui.get = (id) => ({
    ...get(id),
    isVisible: async () => id === Handles.spaceEnd,
    tap: async () => {
      throw failure;
    },
  });
  await expect(endActiveSpace(ui)).rejects.toBe(failure);
});

// regression: live-multiplayer-wrong-time-control
test('a previous 2+1 choice is changed to the requested 5+0 before finding an opponent', async () => {
  const { ui, taps } = loadingScreen();
  await startMultiplayerSearch('5+0')(ui);
  expect(
    await ui.get('multiplayer-open-time-control').attribute('data-time-control')
  ).toBe('5+0');
  expect(taps).toEqual([
    'multiplayer-open-find',
    'multiplayer-open-time-control',
    'multiplayer-time-control-5-0',
    'multiplayer-find',
  ]);
});

test('an unchanged 2+1 clock refuses to start a search requested at 5+0', async () => {
  const { ui, taps } = loadingScreen();
  const get = ui.get.bind(ui);
  ui.get = (id) => ({ ...get(id), key: async () => {} });
  await expect(startMultiplayerSearch('5+0')(ui)).rejects.toThrow(
    '5+0 was not selected'
  );
  expect(taps).not.toContain('multiplayer-find');
});

async function matchedDuringStop(ongoing: boolean, matched: boolean) {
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

// regression: multiplayer-cleanup-search-matches-before-stop
test('cleanup retires the match that replaces a search before Stop receives its tap', async () => {
  const { ui, taps } = await matchedDuringStop(false, true);
  await retirePreviousMultiplayer(ui);
  expect(taps).toEqual([]);
});

test.each([
  [false, false],
  [false, true],
  [true, false],
  [true, true],
])(
  'search transition ongoing=%s matched=%s preserves cleanup failures',
  async (ongoing, matched) => {
    const { ui, taps } = await matchedDuringStop(ongoing, matched);
    if (!matched) {
      await expect(retirePreviousMultiplayer(ui)).rejects.toThrow(
        'search control disappeared'
      );
      return;
    }
    await retirePreviousMultiplayer(ui);
    expect(taps).toEqual(
      ongoing
        ? [
            'multiplayer-open-commands',
            'multiplayer-abort',
            'multiplayer-confirm',
            'multiplayer-dismiss',
          ]
        : []
    );
  }
);

// regression: multiplayer-find-before-result-paints
// regression: multiplayer-find-fresh-hub-paints-late
// regression: multiplayer-find-folded-result-details
test.each(['result', 'hub', 'folded result'])(
  'Find waits for a delayed %s',
  async (destination) => {
    const { ui, taps } = loadingScreen();
    const get = ui.get.bind(ui);
    let ready = false;
    const details = 'game-result-overlay-details';
    ui.get = (id) => {
      const node = get(id);
      return {
        ...node,
        isVisible: async () =>
          ready &&
          id ===
            (destination === 'hub'
              ? 'multiplayer-find'
              : destination === 'folded result' && !taps.includes(details)
                ? details
                : 'multiplayer-open-find'),
        wait: async (state, options) => {
          expect(id).toBe('multiplayer-find');
          expect(state).toBe('visible');
          expect(options?.visibleOr).toEqual([
            'multiplayer-open-find',
            details,
          ]);
          ready = true;
        },
        expect: {
          ...node.expect,
          visible: async () => {
            expect(ready).toBe(true);
            if (destination !== 'hub')
              expect(taps).toContain('multiplayer-open-find');
          },
        },
      };
    };
    await openMultiplayerFind(ui);
    expect(taps).toEqual(
      destination === 'hub'
        ? []
        : destination === 'result'
          ? ['multiplayer-open-find']
          : [details, 'multiplayer-open-find']
    );
  }
);

// regression: multiplayer-cleanup-waits-for-new-search
test('retiring a rematch ends its space without waiting for another search to become available', async () => {
  const { ui, taps } = loadingScreen(true);
  const get = ui.get.bind(ui);
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      isVisible: async () => id === Handles.spaceEnd || node.isVisible(),
      expect: {
        ...node.expect,
        visible: async (options) => {
          if (id === 'multiplayer-find')
            throw new Error('Finish your matched game first');
          await node.expect.visible(options);
        },
      },
    };
  };
  await endMultiplayerSpace(ui);
  expect(taps).toContain('multiplayer-abort');
  expect(taps).toContain(Handles.spaceEndConfirm);
  expect(taps).not.toContain('multiplayer-open-find');
});

// regression: multiplayer-finishes-before-abort-confirmation
test.each(['black', 'ongoing', null])(
  'cleanup handles a refused abort with outcome %s',
  async (outcome) => {
    const { ui, taps } = loadingScreen(true);
    const get = ui.get.bind(ui);
    let confirmed = false;
    ui.get = (id) => {
      const node = get(id);
      return {
        ...node,
        attribute: async () => (confirmed ? outcome : 'ongoing'),
        isVisible: async () =>
          id === 'multiplayer-dismiss' ? false : node.isVisible(),
        wait: async () => {},
        tap: async () => {
          if (id === 'multiplayer-confirm') confirmed = true;
          if (id === 'multiplayer-dismiss')
            throw new Error('abort refused: game finished');
          await node.tap();
        },
      };
    };
    if (outcome === 'black') {
      await retirePreviousMultiplayer(ui);
      expect(taps.at(-1)).toBe('multiplayer-cancel');
    } else {
      await expect(retirePreviousMultiplayer(ui)).rejects.toThrow(
        'retirement was refused'
      );
      expect(taps).toEqual([
        'multiplayer-open-commands',
        'multiplayer-abort',
        'multiplayer-confirm',
        'multiplayer-cancel',
        'multiplayer-open-commands',
        'multiplayer-resign',
        'multiplayer-confirm',
      ]);
    }
  }
);

// regression: multiplayer-retirement-pending-cancel
test('cleanup waits for an outcome while pending confirmation still shows Cancel', async () => {
  const { ui, taps } = loadingScreen(true);
  const get = ui.get.bind(ui);
  let settled = false;
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      isVisible: async () =>
        id === 'multiplayer-dismiss' ? settled : node.isVisible(),
      attribute: async () => (settled ? 'aborted' : 'ongoing'),
      wait: async (_state, options) => {
        if (options?.visibleOr?.includes('multiplayer-cancel')) return;
        settled = true;
      },
    };
  };
  await retirePreviousMultiplayer(ui);
  expect(taps.at(-1)).toBe('multiplayer-dismiss');
});
