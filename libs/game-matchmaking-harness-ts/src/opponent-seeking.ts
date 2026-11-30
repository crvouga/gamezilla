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

const SPACE_ARRIVAL_MS = 10_000;

export const givenGameSpace = scenarioAction({
  name: 'givenGameSpace',
  act: async (s, actor: string) => {
    const id = await multiplayerSpaceId(s, actor);
    if (id !== null) {
      await s.actors.get(actor)!.openLink(`/space/${id}`);
      return;
    }
    await Promise.resolve(createSpace.act(s, actor));
    await pollUntil(
      s,
      async () => ((await multiplayerSpaceId(s, actor)) === null ? null : true),
      { maxMs: SPACE_ARRIVAL_MS, description: `${actor}'s new space` }
    );
  },
});

const FINDING_SURFACES = [
  MULTIPLAYER_SCREEN,
  'multiplayer-game',
  'multiplayer-waiting',
  'multiplayer-find',
  'multiplayer-access-denial',
  'multiplayer-unavailable',
] as const;

export const GAME_SESSION_CONTENT = 'game-session-content';

const NOWHERE_TO_FIND = [Handles.spaceEnded, Handles.spaceNotFound] as const;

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
  if (visible.has(Handles.spaceJoinPrompt))
    return visible.has(Handles.spaceJoin) ? Handles.spaceJoin : null;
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

export async function tapWayIn(
  ui: HarnessActor['ui'],
  step: string
): Promise<void> {
  const node = ui.get(step);
  try {
    if (step === Handles.navBack) await tapSpaceBarControl(ui, step, 5_000);
    else await node.tap();
  } catch (error) {
    if (await node.isVisible()) throw error;
  }
}

export type FindingAnOpponentLook = {
  readonly visible: ReadonlySet<string>;
  readonly stage: string | null;
  readonly step: ReturnType<typeof findingAnOpponentStep>;
};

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
  if (!(await device.currentPath()).includes(spaceId)) {
    await device.openLink(`/space/${spaceId}`);
    await waitForActorRestart(s, device);
  }
  await s.session.waitForIdle();
  const ui = await actorUi(s, actor);
  const family = gameFamilyOf(s, gameId);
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

export const openFindingAnOpponent = scenarioAction({
  name: 'openFindingAnOpponent',
  act: (s, actor: string, gameId: string) =>
    reachFindingAnOpponent(s, actor, gameId, false),
});

export const openFindingAnOpponentIfAny = scenarioAction({
  name: 'openFindingAnOpponentIfAny',
  act: (s, actor: string, gameId: string) =>
    reachFindingAnOpponent(s, actor, gameId, true),
});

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
  if (
    matchChoiceOf(timeControl)?.clock === null &&
    (await openMultiplayerPlace(s, actor, 'home')) !== 'unreachable'
  ) {
    await forgetMultiplayerReply(s, actor);
    await ui.get('multiplayer-find').tap();
    await s.session.waitForIdle();
    return;
  }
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

export const findGameOpponentOutsideSpaces = scenarioAction({
  name: 'findGameOpponentOutsideSpaces',
  act: async (s, actor: string, gameId: string, timeControl: string) => {
    await ensureActor(s, actor);
    await seekFromFindingAnOpponent(s, actor, gameId, timeControl);
  },
});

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
