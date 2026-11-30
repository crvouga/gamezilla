import {
  defaultMatchChoice,
  matchChoiceOf,
} from '@libs/game-matchmaking-shared-ts/match-choice';
import { timeControlKey } from '@libs/game-matchmaking-shared-ts/time-control';
import {
  actorUi,
  ensureActor,
  pollUntil,
  scenarioAction,
  waitForActorRestart,
} from '@libs/harness-ts/actor-ui';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import {
  chooseGameMode,
  gameFamilyOf,
  gameTile,
  setUpGameMode,
} from '@libs/harness-ts/game-tiles';
import type { HarnessActor, ProductHarness } from '@libs/harness-ts/harness';
import { playerIdOf } from '@libs/harness-ts/identity';
import { bringToFront } from '@libs/harness-ts/observations';
import { backToTabs } from '@libs/harness-ts/shell-actions';
import { createSpace } from '@libs/spaces-harness-ts/space-actions';
import { tapSpaceBarControl } from '@libs/spaces-harness-ts/space-bar-gestures';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import {
  forgetMultiplayerReply,
  sendMultiplayerCommand,
} from './multiplayer-commands';
import {
  MULTIPLAYER_SCREEN,
  openMultiplayerPlace,
  returnToMultiplayerHome,
} from './multiplayer-places';
import { multiplayerView } from './multiplayer-reads';
import { clockChoiceOf, requestGameOpponent } from './multiplayer-search-ui';
import { multiplayerSpaceId } from './multiplayer-spaces';
import { holdOpponentPool } from './opponent-pool-hold';

/**
 * `actor` seeks an opponent for `gameId` from their own space, through the
 * game's shared choices, whichever game it is, at `clockChoice` as finding an
 * opponent offers it (with or without the game's clock namespace; the
 * screen's default choice unless named).
 */
export const seekGameOpponent = scenarioAction({
  name: 'seekGameOpponent',
  act: async (s, actor: string, gameId: string, clockChoice?: string) => {
    await Promise.resolve(signInWithGoogle.act(s, actor));
    await Promise.resolve(backToTabs.act(s, actor));
    await Promise.resolve(createSpace.act(s, actor));
    const ui = await actorUi(s, actor);
    await ui.get(gameTile(s, gameId)).tap();
    await ui.get(Handles.gameChoices).expect.visible();
    await ui.get(Handles.gameChoice('multiplayer')).tap();
    if (gameFamilyOf(s, gameId) !== gameId) {
      await ui.get(Handles.gameMode(gameId)).expect.visible();
      await setUpGameMode(s, ui, gameId);
    }
    const matched = s.harness.composition.app.turnGames.capability(
      gameId,
      'matchmaking'
    );
    if (matched === undefined)
      throw new Error(`${gameId} offers no finding an opponent`);
    await Promise.resolve(
      requestGameOpponent.act(
        s,
        actor,
        clockChoice ?? defaultMatchChoice(matched)
      )
    );
  },
});

/** How long a new space's upload may take to reach the server. */
const SPACE_ARRIVAL_MS = 10_000;

/**
 * Given setup: `actor`'s space to seek an opponent from, open on their
 * device; a person without one starts it.
 */
export const givenGameSpace = scenarioAction({
  name: 'givenGameSpace',
  act: async (s, actor: string) => {
    const id = await multiplayerSpaceId(s, actor);
    if (id !== null) {
      await s.actors.get(actor)!.openLink(`/space/${id}`);
      return;
    }
    await Promise.resolve(createSpace.act(s, actor));
    // A device shows its new space before the server holds it, and a
    // search's fixture is made on the server: wait for the space to arrive.
    await pollUntil(
      s,
      async () => ((await multiplayerSpaceId(s, actor)) === null ? null : true),
      { maxMs: SPACE_ARRIVAL_MS, description: `${actor}'s new space` }
    );
  },
});

/**
 * What finding an opponent shows: any of its places (each carries the
 * screen's mark), named too by what a stage opens on.
 */
const FINDING_SURFACES = [
  MULTIPLAYER_SCREEN,
  'multiplayer-game',
  'multiplayer-waiting',
  'multiplayer-find',
  'multiplayer-access-denial',
  'multiplayer-unavailable',
] as const;

/**
 * A game session's screen. Without a Back beside it, it is a space held on
 * a game session under way: no way to finding an opponent is offered.
 */
export const GAME_SESSION_CONTENT = 'game-session-content';

/** Where a device can show no finding an opponent at all. */
const NOWHERE_TO_FIND = [Handles.spaceEnded, Handles.spaceNotFound] as const;

/**
 * Every handle {@link findingAnOpponentStep} reads, in the order it reads
 * them, for the game whose tile is `gameId`'s: a mode's game is its family.
 *
 * The page goes on changing between one read and the next, so the order
 * matters. The ways in come first, then the space's states in the order a
 * device shows them (loading, then the join preview, then what is inside).
 * A way in seen on screen was there before every state that overrides it
 * was read, so a state appearing during the look is never missed: a space
 * whose loading frame mounts mid-look never reads as a bare Back that
 * leaves it.
 */
export function findingAnOpponentHandles(gameId: string): readonly string[] {
  return [
    Handles.gameChoice('multiplayer'),
    Handles.gameMenu(gameId),
    Handles.navBack,
    Handles.spaceJoin,
    Handles.spaceLoading,
    Handles.spaceJoinPrompt,
    ...FINDING_SURFACES,
    ...NOWHERE_TO_FIND,
    GAME_SESSION_CONTENT,
    'game-back-stay',
  ];
}

/**
 * The next step towards finding an opponent for the game offered by
 * `gameId`'s tile (a mode's game is its family), from the handles
 * on screen: `arrived` once it (or, `whereverItCan`, an ended or missing
 * space) shows, `nowhere` for an ended or missing space otherwise, the way in
 * to tap, or `null` while nothing is shown yet. An ended or missing space
 * also shows Back, but that Back leaves the space and is never a way in.
 */
export function findingAnOpponentStep(
  visible: ReadonlySet<string>,
  gameId: string,
  whereverItCan: boolean
): 'arrived' | 'nowhere' | string | null {
  if (visible.has(Handles.spaceLoading)) return null;
  if (visible.has('game-back-stay')) return 'game-back-stay';
  if (FINDING_SURFACES.some((surface) => visible.has(surface)))
    return 'arrived';
  if (NOWHERE_TO_FIND.some((surface) => visible.has(surface)))
    return whereverItCan ? 'arrived' : 'nowhere';
  // A second device enters through the join preview. Its Back leaves the
  // space entirely, including while the host's session is reopening.
  if (visible.has(Handles.spaceJoinPrompt))
    return visible.has(Handles.spaceJoin) ? Handles.spaceJoin : null;
  // The space stays on a game session under way: its board is as far as it goes.
  if (visible.has(GAME_SESSION_CONTENT) && !visible.has(Handles.navBack))
    return 'arrived';
  return (
    [
      Handles.gameChoice('multiplayer'),
      Handles.gameMenu(gameId),
      Handles.navBack,
    ].find((way) => visible.has(way)) ?? null
  );
}

/**
 * Tap a way in that was on screen, unless it goes before the tap lands: a
 * second device's join prompt gives way to the space once its membership
 * arrives, and the caller looks again at what shows instead.
 */
export async function tapWayIn(
  ui: HarnessActor['ui'],
  step: string
): Promise<void> {
  const node = ui.get(step);
  try {
    if (step === Handles.navBack) await tapSpaceBarControl(ui, step, 5_000);
    else await node.tap();
  } catch (error) {
    // regression: second-device-join-gone-before-tap
    if (await node.isVisible()) throw error;
  }
}

export type FindingAnOpponentLook = {
  readonly visible: ReadonlySet<string>;
  /** Finding an opponent's stage, when its screen shows. */
  readonly stage: string | null;
  /** {@link findingAnOpponentStep}, or `null` while the stage is loading. */
  readonly step: ReturnType<typeof findingAnOpponentStep>;
};

/**
 * One look at the device: each handle of {@link findingAnOpponentHandles},
 * in that order, and the step it leads to.
 */
export async function lookTowardsFindingAnOpponent(
  ui: Pick<HarnessActor['ui'], 'get'>,
  gameId: string,
  whereverItCan: boolean
): Promise<FindingAnOpponentLook> {
  const visible = new Set<string>();
  for (const handle of findingAnOpponentHandles(gameId))
    if (await ui.get(handle).isVisible()) visible.add(handle);
  const stage = visible.has(MULTIPLAYER_SCREEN)
    ? await ui.get(MULTIPLAYER_SCREEN).attribute('data-stage')
    : null;
  // Still reading the game and the search: nothing to act on yet.
  if (stage === 'loading') return { visible, stage, step: null };
  return {
    visible,
    stage,
    step: findingAnOpponentStep(visible, gameId, whereverItCan),
  };
}

async function reachFindingAnOpponent(
  s: ProductHarness,
  actor: string,
  gameId: string,
  whereverItCan: boolean
): Promise<void> {
  await holdOpponentPool(s);
  await ensureActor(s, actor);
  const spaceId = await multiplayerSpaceId(s, actor);
  if (spaceId === null) {
    if (whereverItCan) return;
    throw new Error(`${actor} has no space to play in`);
  }
  const device = s.actors.get(actor)!;
  // regression: space-link-startup-counted-as-opening
  if (!(await device.currentPath()).includes(spaceId)) {
    await device.openLink(`/space/${spaceId}`);
    await waitForActorRestart(s, device);
  }
  await s.session.waitForIdle();
  const ui = await actorUi(s, actor);
  // A game is offered once, by its family's tile, whatever its modes.
  const family = gameFamilyOf(s, gameId);
  // Every change in what the device showed, and when since the first look,
  // so a timeout tells its story and where its time went.
  const clock = s.session.ports.clock;
  const began = clock.now();
  const elapsed = (): string => `${String(clock.now() - began)}ms`;
  const looks: { seen: string; times: number; at: string }[] = [];
  const saw = (seen: string): void => {
    const last = looks.at(-1);
    if (last?.seen === seen) last.times += 1;
    else looks.push({ seen, times: 1, at: elapsed() });
  };
  await pollUntil(
    s,
    async () => {
      await bringToFront(s, actor);
      const look = await lookTowardsFindingAnOpponent(
        ui,
        family,
        whereverItCan
      );
      const { step } = look;
      saw(
        `[${[...look.visible].join(', ')}] stage=${String(look.stage)} step=${String(step)}`
      );
      if (step === 'arrived') {
        if (await chooseGameMode(ui, gameId)) return null;
        return true;
      }
      if (step === 'nowhere')
        throw new Error(`${actor}'s space has no finding an opponent left`);
      if (step === null) return null;
      await tapWayIn(ui, step);
      saw(`tapped ${step} until ${elapsed()}`);
      if (step === 'game-back-stay') {
        await ui.get(step).expect.hidden({ timeoutMs: 5_000 });
        return true;
      }
      return null;
    },
    {
      maxMs: 15_000,
      stepMs: 1,
      description: async () =>
        `${actor} opens finding an opponent (saw ${(looks.length > 40
          ? [
              { seen: '…', times: looks.length - 40, at: '' },
              ...looks.slice(-40),
            ]
          : looks
        )
          .map((look) => `${look.seen} x${String(look.times)} @${look.at}`)
          .join(' -> ')})`,
      actor,
    }
  );
}

/**
 * `actor` opens finding an opponent for `gameId` in their space, from
 * wherever their device is: back to the game's choices, the game picked
 * when the space has not picked one yet, then the choice itself.
 */
export const openFindingAnOpponent = scenarioAction({
  name: 'openFindingAnOpponent',
  act: (s, actor: string, gameId: string) =>
    reachFindingAnOpponent(s, actor, gameId, false),
});

/**
 * `actor` opens finding an opponent for `gameId` as far as their device
 * can: nothing without a space to play in, and a space that has ended or is
 * gone shows only that. A model's person may try it on any device.
 */
export const openFindingAnOpponentIfAny = scenarioAction({
  name: 'openFindingAnOpponentIfAny',
  act: (s, actor: string, gameId: string) =>
    reachFindingAnOpponent(s, actor, gameId, true),
});

/** Choose the clock choice and find, or send what a stale screen would. */
async function seekFromFindingAnOpponent(
  s: ProductHarness,
  actor: string,
  gameId: string,
  timeControl: string
) {
  await reachFindingAnOpponent(s, actor, gameId, true);
  const ui = await actorUi(s, actor);
  if (await ui.get('multiplayer-access-denial').isVisible()) return;
  const choice = ui.get(
    `multiplayer-time-control-${timeControlKey(clockChoiceOf(timeControl))}`
  );
  // The search's hub is where an idle screen opens, and one row from a
  // finished game's result.
  if (
    matchChoiceOf(timeControl)?.clock === null &&
    (await openMultiplayerPlace(s, actor, 'home')) !== 'unreachable'
  ) {
    await forgetMultiplayerReply(s, actor);
    await ui.get('multiplayer-find').tap();
    await s.session.waitForIdle();
    return;
  }
  // The clock choices are a place of their own, one row from the hub.
  const clocks = await openMultiplayerPlace(s, actor, 'time-control');
  if (!(await choice.isVisible())) {
    if (clocks === 'opened') await returnToMultiplayerHome(s, actor);
    await Promise.resolve(
      sendMultiplayerCommand.act(s, actor, {
        name: 'findChessOpponent',
        args: { timeControl, requestId: s.session.ports.createId() },
      })
    );
    return;
  }
  await forgetMultiplayerReply(s, actor);
  await choice.tap();
  await ui.get('multiplayer-find').tap();
  await s.session.waitForIdle();
}

/**
 * `actor` seeks an opponent for `gameId` at `timeControl` (in the game's
 * clock namespace) from finding an opponent in their space — a person
 * without one starts it, as seeking from the game's choices does — opened as
 * far as their device can: they choose the clock choice and find. A screen
 * that cannot express
 * the request — a clock choice it does not offer, or a search, matched game
 * or game session already under way — sends the same command a stale screen
 * on another device would.
 */
export const findGameOpponent = scenarioAction({
  name: 'findGameOpponent',
  act: async (s, actor: string, gameId: string, timeControl: string) => {
    await ensureActor(s, actor);
    if (
      (await multiplayerSpaceId(s, actor)) === null &&
      (await playerIdOf(s, actor)) !== null
    )
      await Promise.resolve(createSpace.act(s, actor));
    await seekFromFindingAnOpponent(s, actor, gameId, timeControl);
  },
});

/**
 * `actor`, who left every space they were in, seeks an opponent for
 * `gameId` at `timeControl` without starting a space: their stale screen
 * sends the command, and whether they may seek from no space is decided
 * by the refusal.
 */
export const findGameOpponentOutsideSpaces = scenarioAction({
  name: 'findGameOpponentOutsideSpaces',
  act: async (s, actor: string, gameId: string, timeControl: string) => {
    await ensureActor(s, actor);
    await seekFromFindingAnOpponent(s, actor, gameId, timeControl);
  },
});

/**
 * `actor` stops seeking from the shared waiting controls. A screen showing
 * no search to stop, such as the matched game it became, sends the same
 * command a stale screen would, for the search the device last held.
 */
export const stopSeekingOpponent = scenarioAction({
  name: 'stopSeekingOpponent',
  act: async (s, actor: string) => {
    const stop = (await actorUi(s, actor)).get('multiplayer-stop');
    if (await stop.isVisible()) {
      await forgetMultiplayerReply(s, actor);
      await stop.tap();
      return;
    }
    const { search } = await multiplayerView(s, actor);
    await Promise.resolve(
      sendMultiplayerCommand.act(s, actor, {
        name: 'stopFindingChessOpponent',
        args: {
          searchId: search?.search_id ?? 'no-search',
          requestId: s.session.ports.createId(),
        },
      })
    );
  },
});

/** What `actor` sees of their wait and the game an opponent brings. */
export async function opponentSearchView(s: ProductHarness, actor: string) {
  const ui = await actorUi(s, actor);
  return {
    ...(await multiplayerView(s, actor)),
    waiting: await ui.get('multiplayer-waiting').isVisible(),
    board: await ui.get(Handles.multiplayerBoard).isVisible(),
  };
}

export const OPPONENT_SEEKING_ACTIONS = [
  seekGameOpponent,
  findGameOpponent,
  findGameOpponentOutsideSpaces,
  givenGameSpace,
  openFindingAnOpponent,
  stopSeekingOpponent,
];
