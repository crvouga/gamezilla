import { expect, test } from 'bun:test';
import { endActiveSpace } from '@libs/runtime-harness-ts/journey-gestures';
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

/**
 * A device on finding an opponent, as its places stand: a game that is
 * unfinished (`leftover`) keeps its commands one press from the board, and
 * one that is over keeps the search's hub one row from its result. The
 * hub's clock row names the clock chosen, at first a previous run's 2+1.
 */
function loadingScreen(leftover = false): { ui: Driver; taps: string[] } {
  let ongoing = leftover;
  let commands = false;
  let hub = false;
  let selected = '2+1';
  const taps: string[] = [];
  const unused = (): never => {
    throw new Error('unexpected gesture');
  };
  const ui: Driver = {
    kind: 'loading-permission',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: async () => '',
    get: (id): DriverNode => ({
      get: unused,
      attribute: async (name) => {
        if (name === 'data-time-control') return selected;
        return ongoing ? 'ongoing' : null;
      },
      tapAt: unused,
      drag: unused,
      layout: unused,
      selectFile: unused,
      input: unused,
      clear: unused,
      key: async (key) => {
        expect(key).toBe('enter');
        if (ongoing)
          throw new Error('the previous game still owns the account');
        selected = id.slice(CLOCK_CHOICE.length).replace('-', '+');
        taps.push(id);
      },
      scroll: unused,
      wait: async (state, options) => {
        expect(state).toBe('visible');
        if (id === 'multiplayer-dismiss') return;
        expect(options?.visibleOr).toEqual([
          'multiplayer-open-find',
          'game-result-overlay-details',
        ]);
        expect(hub || !ongoing).toBe(true);
      },
      text: unused,
      isVisible: async () =>
        // The app's chrome is up: its account control shows.
        id === Handles.statusCurrentUser ||
        id === 'multiplayer-game' ||
        (id === 'multiplayer-dismiss' && !ongoing) ||
        (id === 'multiplayer-open-commands' && ongoing) ||
        (id === 'multiplayer-abort' && ongoing && commands) ||
        (id === 'multiplayer-open-find' && !ongoing && !hub) ||
        (id === 'multiplayer-find' && hub) ||
        // A permission surface that shows while the screen loads.
        id === 'multiplayer-access-denial',
      tap: async () => {
        taps.push(id);
        if (id === 'multiplayer-open-commands') commands = true;
        if (id === 'multiplayer-open-find') hub = true;
        if (id === 'multiplayer-confirm') {
          ongoing = false;
          commands = false;
        }
      },
      expect: {
        hidden: async () => {},
        text: unused,
        visible: async () => {
          if (id === 'multiplayer-waiting') taps.push('waiting-row-shown');
        },
      },
    }),
  };
  return { ui, taps };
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
  // Its commands are one press from the board; once it is over, the
  // search's hub is one row from its result, and the clock one row on.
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
          // A game that is over has no commands to open, so no Abort.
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
// Health 46362435041: the rematch rally began between Abort and its confirm.
test('cleanup resigns a game whose Abort was refused because play began', async () => {
  const taps: string[] = [];
  let started = false;
  let commands = false;
  let dialog: string | null = null;
  let outcome = 'ongoing';
  const { ui } = loadingScreen(true);
  const get = ui.get.bind(ui);
  ui.get = (id) => ({
    ...get(id),
    attribute: async () => outcome,
    isVisible: async () =>
      id === 'multiplayer-game' ||
      (id === 'multiplayer-open-commands' && outcome === 'ongoing') ||
      (id === 'multiplayer-abort' && commands && !started) ||
      (id === 'multiplayer-resign' && commands && started) ||
      (id === 'multiplayer-dismiss' && outcome !== 'ongoing'),
    expect: {
      ...get(id).expect,
      visible: async () => {
        if (!(id === 'multiplayer-abort' && commands && !started))
          throw new Error(`${id} is not visible`);
      },
    },
    wait: async () => {},
    tap: async () => {
      taps.push(id);
      if (id === 'multiplayer-open-commands') commands = true;
      if (id === 'multiplayer-abort' || id === 'multiplayer-resign')
        dialog = id;
      if (id === 'multiplayer-cancel') dialog = null;
      if (id === 'multiplayer-confirm') {
        // The rally begins before the abort lands.
        started = true;
        if (dialog === 'multiplayer-resign') outcome = 'white';
      }
    },
  });
  await retirePreviousMultiplayer(ui);
  expect(outcome).toBe('white');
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
  let elapsed = 0;
  const act = async (
    name: string,
    gestures: (driver: Driver) => Promise<void>
  ) => {
    await gestures(ui);
    if (name === 'observeMultiplayerGame') elapsed += 6000;
  };
  await prepareUnfinishedMultiplayerGame({
    runId: 'recovery-setup',
    now: async () => elapsed,
    elapse: async (milliseconds) => {
      elapsed += milliseconds;
    },
    browser: null,
    showsPuzzleAnswers: false,
    open: async () => {},
    openAndChooseSettings: async () => {
      throw new Error('Unexpected app opening');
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
  });
  expect(moves).toEqual(['e4', 'e4', 'e5']);
  expect(elapsed).toBe(12000);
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
      // A refused Abort is followed by Resign; a refused Resign stays on
      // screen for the failure report.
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
