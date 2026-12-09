import { describe, expect, test } from 'bun:test';
import { hostSpace } from '@libs/runtime-harness-ts/journey-gestures';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  Driver,
  DriverNode,
  DriverWaitOptions,
  WaitState,
  WaitTextCondition,
} from '@pkgs/ui-testing-root-shared-ts/driver';

const HOST = 'OldMink726';

type Screen = 'spaces' | 'profile' | 'settings' | 'join' | 'in-space' | 'ended';

type World = {
  screen: Screen;
  spacesLeft: number;
  listReady: boolean;
  confirm: boolean;
  dismiss: boolean;
  created: boolean;
  endLanded: boolean;
  profileReady: boolean;
  cardReady: boolean;
  readonly taps: string[];
  autoJoin: boolean;
};

function spacesListShown(world: World): boolean {
  return world.screen === 'spaces' && world.listReady;
}

function navigationVisible(world: World, id: string): boolean | undefined {
  if (id === Handles.statusCurrentUser) return true;
  if (id === Handles.tabSpaces || id === Handles.tabProfile)
    return world.screen === 'spaces' || world.screen === 'profile';
  return undefined;
}

function hostingVisible(world: World, id: string): boolean | undefined {
  if (id === Handles.spaceStart) return world.screen === 'spaces';
  if (id === Handles.spacesListReady) return spacesListShown(world);
  if (id === Handles.spacesHostingCount)
    return spacesListShown(world) && world.spacesLeft > 0;
  if (id === Handles.spaceCard(HOST))
    return spacesListShown(world) && world.spacesLeft > 0 && world.cardReady;
  return undefined;
}

function profileVisible(world: World, id: string): boolean | undefined {
  if (id === Handles.profileDisplayUsername)
    return world.screen === 'profile' && world.profileReady;
  return undefined;
}

function tabVisible(world: World, id: string): boolean | undefined {
  return (
    navigationVisible(world, id) ??
    hostingVisible(world, id) ??
    profileVisible(world, id)
  );
}

function spaceVisible(world: World, id: string): boolean | undefined {
  if (id === Handles.spaceJoin) return world.screen === 'join';
  if (id === Handles.spaceClose) return world.screen === 'in-space';
  if (id === Handles.spaceStop)
    return world.screen === 'in-space' && world.endLanded;
  if (id === Handles.spaceStopConfirm) return world.confirm;
  if (id === Handles.spaceMutationDismiss) return world.dismiss;
  return undefined;
}

function lifecycleVisible(world: World, id: string): boolean | undefined {
  if (id === Handles.spaceStopped) return world.screen === 'ended';
  if (id === Handles.spaceTitle) return world.created;
  if (id === Handles.spaceMembersButton) return world.screen === 'in-space';
  if (id === Handles.navBack) {
    return (
      world.screen === 'settings' ||
      world.screen === 'join' ||
      world.screen === 'in-space' ||
      world.screen === 'ended'
    );
  }
  return undefined;
}

function visible(world: World, id: string): boolean {
  return (
    tabVisible(world, id) ??
    spaceVisible(world, id) ??
    lifecycleVisible(world, id) ??
    false
  );
}

function applyNavigationTap(world: World, id: string): boolean {
  if (id === Handles.tabProfile) {
    world.screen = 'profile';
    return true;
  }
  if (id === Handles.navBack && world.screen === 'settings') {
    world.screen = 'profile';
    return true;
  }
  if (id === Handles.tabSpaces || id === Handles.navBack) {
    world.screen = 'spaces';
    world.confirm = false;
    return true;
  }
  return false;
}

function applySpaceTap(world: World, id: string): void {
  if (id === Handles.spaceCard(HOST)) world.screen = 'join';
  else if (id === Handles.spaceJoin) world.screen = 'in-space';
  else if (id === Handles.spaceStop) world.confirm = true;
  else if (id === Handles.spaceStopConfirm) {
    world.confirm = false;
    world.dismiss = true;
  } else if (id === Handles.spaceMutationDismiss) {
    world.dismiss = false;
    world.spacesLeft -= 1;
    world.screen = 'ended';
  } else if (id === Handles.spaceStart) {
    world.created = true;
    world.screen = 'in-space';
  }
}

function applyTap(world: World, id: string): void {
  world.taps.push(id);
  if (!applyNavigationTap(world, id)) applySpaceTap(world, id);
}

function assertNodeState(
  world: World,
  id: string,
  state: WaitState | WaitTextCondition
): void {
  if (typeof state === 'object') return;
  if (state === 'visible' && !visible(world, id)) {
    throw new Error(`${id} is not visible`);
  }
  if (state === 'hidden' && visible(world, id)) {
    throw new Error(`${id} is visible`);
  }
}

function revealOnExpect(world: World, id: string): void {
  if (id === Handles.spacesListReady) world.listReady = true;
  if (id === Handles.spaceCard(HOST)) world.cardReady = true;
  if (id === Handles.profileDisplayUsername) world.profileReady = true;
  if (id === Handles.spaceStop) world.endLanded = true;
}

function unusedNodeGesture(): Promise<never> {
  return Promise.reject(new Error('unused'));
}

function node(world: World, id: string): DriverNode {
  return {
    get: () => {
      throw new Error('the host-space journey does not read nested nodes');
    },
    attribute: () => Promise.resolve(null),
    tap: async () => {
      if (id === Handles.spaceJoin && world.autoJoin) {
        world.screen = 'in-space';
        throw new Error('Join disappeared as saved participation opened');
      }
      assertNodeState(world, id, 'visible');
      applyTap(world, id);
    },
    tapAt: unusedNodeGesture,
    drag: unusedNodeGesture,
    layout: () => Promise.resolve(null),
    selectFile: async () => {},
    input: unusedNodeGesture,
    clear: unusedNodeGesture,
    key: unusedNodeGesture,
    scroll: unusedNodeGesture,
    wait: (
      state: WaitState | WaitTextCondition,
      _options?: DriverWaitOptions
    ) => {
      assertNodeState(world, id, state);
      return Promise.resolve();
    },
    expect: {
      visible: () => {
        revealOnExpect(world, id);
        assertNodeState(world, id, 'visible');
        return Promise.resolve();
      },
      hidden: () => {
        assertNodeState(world, id, 'hidden');
        return Promise.resolve();
      },
      text: () => Promise.resolve(),
    },
    isVisible: () => Promise.resolve(visible(world, id)),
    text: () => {
      assertNodeState(world, id, 'visible');
      return Promise.resolve(
        id === Handles.profileDisplayUsername ? `@${HOST}` : null
      );
    },
  };
}

function driver(
  spacesLeft: number,
  listReady = true,
  profileReady = true
): {
  readonly ui: Driver;
  readonly world: World;
} {
  const world: World = {
    screen: 'spaces',
    spacesLeft,
    listReady,
    confirm: false,
    dismiss: false,
    created: false,
    endLanded: true,
    profileReady,
    cardReady: true,
    taps: [],
    autoJoin: false,
  };
  const ui: Driver = {
    kind: 'script',
    launch: () => Promise.resolve(),
    close: () => Promise.resolve(),
    get: (id) => node(world, id),
    key: () => Promise.reject(new Error('unused')),
    snapshotHtml: () => Promise.resolve(null),
  };
  return { ui, world };
}

function expectJoinedThenEnded(
  taps: readonly string[],
  leftovers: number
): void {
  const joins = taps.filter((id) => id === Handles.spaceJoin);
  const ends = taps.filter((id) => id === Handles.spaceStopConfirm);
  expect(joins).toEqual(
    Array.from({ length: leftovers }, () => Handles.spaceJoin)
  );
  expect(ends).toEqual(
    Array.from({ length: leftovers }, () => Handles.spaceStopConfirm)
  );
  expect(taps.indexOf(Handles.spaceJoin)).toBeLessThan(
    taps.indexOf(Handles.spaceStopConfirm)
  );
  expect(taps.lastIndexOf(Handles.spaceJoin)).toBeLessThan(
    taps.lastIndexOf(Handles.spaceStopConfirm)
  );
  expect(taps.lastIndexOf(Handles.spaceStart)).toBeGreaterThan(
    taps.lastIndexOf(Handles.spaceStopConfirm)
  );
}

describe('hostSpace', () => {
  // regression: journey-leftover-card-profile-hydration
  test('waits for a hosted card whose profile is still hydrating', async () => {
    const { ui, world } = driver(1);
    world.cardReady = false;
    await hostSpace(ui);
    expectJoinedThenEnded(world.taps, 1);
    expect(world.spacesLeft).toBe(0);
    expect(world.created).toBe(true);
  });

  // regression: journey-end-space-in-overflow
  // regression: journey-end-covered-by-own-overflow-menu
  test('waits for End on a late bar before tapping it', async () => {
    const { ui, world } = driver(1);
    world.endLanded = false;
    await hostSpace(ui);
    expectJoinedThenEnded(world.taps, 1);
    expect(world.taps).toContain(Handles.spaceStop);
    expect(world.created).toBe(true);
  });

  // regression: journey-host-blocked-by-leftover-spaces
  // regression: journey-leftover-opens-on-join
  test('ends leftover live spaces before opening a new one', async () => {
    const { ui, world } = driver(2);
    await hostSpace(ui);
    expectJoinedThenEnded(world.taps, 2);
    expect(world.spacesLeft).toBe(0);
    expect(world.created).toBe(true);
  });

  // regression: journey-host-readiness-close-in-overflow
  // regression: journey-host-ready-collapsed-minimize
  test('opens a space with its Minimize action available immediately', async () => {
    const { ui, world } = driver(0);
    await hostSpace(ui);
    expect(world.taps).toContain(Handles.spaceStart);
    expect(world.taps).not.toContain(Handles.spaceStop);
    expect(world.taps).not.toContain(Handles.spaceJoin);
    expect(world.created).toBe(true);
    expect(await ui.get(Handles.spaceClose).isVisible()).toBe(true);
  });

  // regression: journey-leftovers-hidden-until-spaces-sync
  test('ends leftovers that appear only once the list has synced', async () => {
    const { ui, world } = driver(1, false);
    await hostSpace(ui);
    expectJoinedThenEnded(world.taps, 1);
    expect(world.spacesLeft).toBe(0);
    expect(world.created).toBe(true);
  });

  // regression: journey-profile-username-route-race
  test('waits for the lazy profile route before reading the host username', async () => {
    const { ui, world } = driver(1, true, false);
    await hostSpace(ui);
    expectJoinedThenEnded(world.taps, 1);
    expect(world.profileReady).toBe(true);
    expect(world.created).toBe(true);
  });
});

// regression: live-space-cleanup-auto-join-race
test('cleanup stops the space when saved participation opens during the Join tap', async () => {
  const { ui, world } = driver(1);
  world.autoJoin = true;
  await hostSpace(ui);
  expect(world.spacesLeft).toBe(0);
  expect(world.created).toBe(true);
});

// regression: journey-host-from-account-settings
test('hosting backs from Settings to Profile and selects Spaces before creating', async () => {
  const { ui, world } = driver(0);
  world.screen = 'settings';
  await hostSpace(ui);
  expect(world.created).toBe(true);
  expect(world.taps[0]).toBe(Handles.navBack);
  expect(world.taps[1]).toBe(Handles.tabSpaces);
  expect(world.taps.at(-1)).toBe(Handles.spaceStart);
});
