import { expect, test } from 'bun:test';
import { confirmSignedIn } from '@libs/runtime-harness-ts/journey-gestures';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

type MenuState = {
  menu: boolean;
  changed: boolean;
  account: boolean;
  opens: number;
  backs: number;
};

const unused = (): never => {
  throw new Error('unexpected gesture');
};

function menuVisible(state: MenuState, inGame: boolean, id: string): boolean {
  if (id === Handles.statusCurrentUser) return true;
  if (id === Handles.globalMenuAccount) return state.menu;
  if (id === Handles.accountSignOut) return state.account;
  if (id === Handles.navBack) return state.account || inGame;
  if (id === Handles.tabProfile) return !state.account && !inGame;
  return false;
}

function menuTap(state: MenuState, id: string): void {
  if (id === Handles.statusCurrentUser) {
    state.menu = true;
    state.opens++;
  } else if (id === Handles.globalMenuAccount) {
    state.menu = false;
    if (!state.changed) {
      state.changed = true;
      throw new Error('menu closed during hydration');
    }
    state.account = true;
  } else if (id === Handles.navBack) {
    state.account = false;
    state.backs++;
  }
}

function menuNode(state: MenuState, inGame: boolean, id: string): DriverNode {
  return {
    get: unused,
    attribute: async (name) =>
      id === Handles.statusCurrentUser && name === 'aria-expanded'
        ? String(state.menu)
        : null,
    tapAt: unused,
    drag: unused,
    layout: unused,
    selectFile: unused,
    input: unused,
    clear: unused,
    key: unused,
    scroll: unused,
    wait: unused,
    text: unused,
    isVisible: async () => menuVisible(state, inGame, id),
    tap: async () => menuTap(state, id),
    expect: {
      hidden: async () => {
        if (menuVisible(state, inGame, id)) throw new Error(`${id} visible`);
      },
      text: unused,
      visible: async () => {
        if (!menuVisible(state, inGame, id)) throw new Error(`${id} hidden`);
      },
    },
  };
}

function menuDriver(state: MenuState, inGame: boolean): Driver {
  return {
    kind: 'hydrating-menu',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: unused,
    get: (id) => menuNode(state, inGame, id),
  };
}

// regression: live-sign-in-menu-closes-during-selection
// regression: journey-account-check-backs-out-of-current-game
test.each([false, true])(
  'account confirmation after menu hydration preserves game context %p',
  async (inGame) => {
    const state: MenuState = {
      menu: false,
      changed: false,
      account: false,
      opens: 0,
      backs: 0,
    };
    await confirmSignedIn(menuDriver(state, inGame));
    expect(state.opens).toBe(2);
    expect(state.changed).toBe(true);
    expect(state.account).toBe(false);
    expect(state.backs).toBe(1);
  }
);
