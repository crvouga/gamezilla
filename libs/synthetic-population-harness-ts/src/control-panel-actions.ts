import { GAME_AUTOMATIONS } from '@libs/game-catalog-shared-ts/game-automations';
import { restartApp } from '@libs/harness-ts/actions';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';
import { runScopedCreateId } from '@libs/harness-ts/run-scope';
import {
  SYNTHETIC_USER_DIRECTORY_PATH,
  syntheticUserPath,
} from '@libs/observatory-shared-ts/observatory-routes';
import { SyntheticUserApplication } from '@libs/synthetic-population-behavior-shared-ts/synthetic-user-application';
import { SyntheticPopulationAdministration } from '@libs/synthetic-population-server-ts/synthetic-population-administration';
import { SyntheticPopulationSession } from '@libs/synthetic-population-server-ts/synthetic-population-session';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { present } from '@pkgs/assert-root-shared-ts/present';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { openSyntheticUserDirectory } from './observatory-actions';
import { openSyntheticGame, syntheticGameView } from './synthetic-game-actions';
import { syntheticUserActor } from './synthetic-sign-in-actions';
import {
  givenSyntheticUser,
  syntheticPopulationPorts,
  syntheticUserNamed,
} from './synthetic-user-fixtures';

const WAIT_MS = 15_000;

async function leasedSession(s: ProductHarness, name: string) {
  const user = await syntheticUserNamed(s, name);
  if (user.worker_id === null) throw new Error(`${name} has no Worker Lease`);
  const lease = {
    userId: user.id,
    workerId: user.worker_id,
    generation: user.generation,
  };
  const sessions = new SyntheticPopulationSession(
    s.harness.serverSql.sqlClient,
    syntheticPopulationPorts(s)
  );
  const renewal = await sessions.renew(lease);
  if (renewal === null) throw new Error(`${name} has lost its Worker Lease`);
  return { lease, sessions, renewal };
}

export const tickSyntheticUser = scenarioAction({
  name: 'tickSyntheticUser',
  act: async (s, name: string) => {
    const { renewal } = await leasedSession(s, name);
    const actor = syntheticUserActor(name);
    await bringToFront(s, actor);
    const application = new SyntheticUserApplication(await actorUi(s, actor), {
      games: GAME_AUTOMATIONS,
      clock: s.harness.clock,
      random: () => 0,
      username: name,
      emit: () => undefined,
    });
    application.authenticated();
    try {
      await application.tick({
        paused: renewal.paused,
        draining: false,
        elapsedMs: 0,
        sessionMs: renewal.config.sessionMs,
      });
    } finally {
      application.close();
    }
  },
});

async function syntheticUsersWithApps(
  s: ProductHarness
): Promise<readonly string[]> {
  const rows = await s.harness.serverSql.sqlClient.query(
    sql<{
      username: string;
    }>`SELECT username FROM population_users WHERE device_id IS NOT NULL AND deleted_at IS NULL ORDER BY username`
  );
  return rows
    .map((row) => row.username)
    .filter((name) => s.actors.has(syntheticUserActor(name)));
}

async function pressEvery(
  s: ProductHarness,
  actor: string,
  command: 'pause-all' | 'resume-all'
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  await Promise.resolve(openSyntheticUserDirectory.act(s, actor));
  if (await ui.get('synthetic-population-denied').isVisible()) return false;
  await ui.get(`synthetic-population-${command}`).tap({ timeoutMs: WAIT_MS });
  await s.session.waitForIdle();
  return !(await ui.get('synthetic-population-control-denied').isVisible());
}

async function confirmEvery(
  s: ProductHarness,
  actor: string,
  command: 'pause-all' | 'resume-all'
): Promise<void> {
  const ui = await actorUi(s, actor);
  await ui.get(`synthetic-population-${command}-confirm`).tap();
  await ui
    .get('synthetic-population-every-done')
    .expect.visible({ timeoutMs: WAIT_MS });
  await ui.get('synthetic-population-every-dismiss').tap();
  await ui.get('synthetic-population-every-done').expect.hidden();
  await s.session.waitForIdle();
}

export const commandEverySyntheticUser = scenarioAction({
  name: 'commandEverySyntheticUser',
  act: async (s, actor: string, command: 'pause-all' | 'resume-all') => {
    if (!(await pressEvery(s, actor, command))) return;
    await confirmEvery(s, actor, command);
  },
});

export const pauseEverySyntheticUser = scenarioAction({
  name: 'pauseEverySyntheticUser',
  act: async (s, actor: string) => {
    if (!(await pressEvery(s, actor, 'pause-all'))) return;
    await confirmEvery(s, actor, 'pause-all');
    for (const name of await syntheticUsersWithApps(s))
      await Promise.resolve(tickSyntheticUser.act(s, name));
  },
});

export const resumeEverySyntheticUser = scenarioAction({
  name: 'resumeEverySyntheticUser',
  act: async (s, actor: string) => {
    await Promise.resolve(
      commandEverySyntheticUser.act(s, actor, 'resume-all')
    );
  },
});

async function openControlPanel(
  s: ProductHarness,
  actor: string,
  name: string
): Promise<boolean> {
  const user = await syntheticUserNamed(s, name);
  const ui = await actorUi(s, actor);
  await present(s.actors.get(actor), 's.actors.get(actor)').openLink(
    syntheticUserPath(user.id)
  );
  await s.session.waitForIdle();
  return !(await ui.get('synthetic-population-inspect-denied').isVisible());
}

async function confirmCommand(
  s: ProductHarness,
  actor: string,
  command: 'pause' | 'resume' | 'restart'
): Promise<void> {
  const ui = await actorUi(s, actor);
  await ui.get(`synthetic-population-${command}`).tap();
  await ui.get(`synthetic-population-${command}-confirm`).tap();
  await ui
    .get(`synthetic-population-${command}-done`)
    .expect.visible({ timeoutMs: WAIT_MS });
  await ui.get(`synthetic-population-${command}-dismiss`).tap();
  await ui.get(`synthetic-population-${command}-done`).expect.hidden();
  await s.session.waitForIdle();
}

export const pauseOneSyntheticUser = scenarioAction({
  name: 'pauseOneSyntheticUser',
  act: async (s, actor: string, name: string) => {
    if (!(await openControlPanel(s, actor, name))) return;
    await confirmCommand(s, actor, 'pause');
    const ui = await actorUi(s, actor);
    await ui
      .get('synthetic-population-availability')
      .expect.text('Synthetic Population state Paused');
    await s.session.waitForIdle();
  },
});

export const resumeSyntheticUser = scenarioAction({
  name: 'resumeSyntheticUser',
  act: async (s, actor: string, name: string) => {
    if (!(await openControlPanel(s, actor, name))) return;
    await confirmCommand(s, actor, 'resume');
    const ui = await actorUi(s, actor);
    await ui
      .get('synthetic-population-availability')
      .expect.text('Synthetic Population state Available');
    await s.session.waitForIdle();
  },
});

export const restartSyntheticUser = scenarioAction({
  name: 'restartSyntheticUser',
  act: async (s, actor: string, name: string) => {
    if (!(await openControlPanel(s, actor, name))) return;
    await confirmCommand(s, actor, 'restart');
    const { lease, sessions, renewal } = await leasedSession(s, name);
    const restart = renewal.commands.find(
      (command) => command.command === 'restart'
    );
    if (restart === undefined) throw new Error(`${name} was not restarted`);
    await Promise.resolve(reopenSyntheticUserApp.act(s, name));
    await sessions.completeCommand(lease, restart.id);
  },
});

export const reopenSyntheticUserApp = scenarioAction({
  name: 'reopenSyntheticUserApp',
  act: async (s, name: string) => {
    const actor = syntheticUserActor(name);
    const path = await present(
      s.actors.get(actor),
      's.actors.get(actor)'
    ).currentPath();
    const board = await syntheticGameView(s, actor);
    await Promise.resolve(restartApp.act(s, actor));
    if (board.gameId === null) return;
    await present(s.actors.get(actor), 's.actors.get(actor)').openLink(path);
    await Promise.resolve(openSyntheticGame.act(s, actor));
  },
});

export const givenPausedSyntheticUsers = scenarioAction({
  name: 'givenPausedSyntheticUsers',
  act: async (s, names: readonly string[]) => {
    for (const name of names)
      await Promise.resolve(givenSyntheticUser.act(s, name, false));
    const administration = new SyntheticPopulationAdministration(
      s.harness.serverSql.sqlClient,
      syntheticPopulationPorts(s)
    );
    for (const name of names) {
      const user = await syntheticUserNamed(s, name);
      const operationId = runScopedCreateId(s)();
      if (
        !(await administration.command(
          user.id,
          { operationId, command: 'pause' },
          runScopedCreateId(s)()
        ))
      )
        throw new Error(`${name} could not be paused`);
    }
  },
});

export async function directoryRowShown(
  s: ProductHarness,
  observer: string,
  name: string
): Promise<string | null> {
  const user = await syntheticUserNamed(s, name);
  await bringToFront(s, observer);
  const row = (await actorUi(s, observer)).get(
    `synthetic-population-user-${user.id}`
  );
  return (await row.isVisible()) ? ((await row.text()) ?? '') : null;
}

export async function directoryControlPanelOffered(
  s: ProductHarness,
  observer: string,
  name: string
): Promise<boolean> {
  const user = await syntheticUserNamed(s, name);
  await bringToFront(s, observer);
  const row = (await actorUi(s, observer)).get(
    `synthetic-population-user-${user.id}`
  );
  return (
    (await row.isVisible()) &&
    (await row.attribute('data-pressable')) === 'true'
  );
}

async function directoryRow(
  s: ProductHarness,
  observer: string,
  name: string
): Promise<string> {
  const user = await syntheticUserNamed(s, name);
  const ui = await actorUi(s, observer);
  await present(s.actors.get(observer), 's.actors.get(observer)').openLink(
    SYNTHETIC_USER_DIRECTORY_PATH
  );
  await s.session.waitForIdle();
  return (await ui.get(`synthetic-population-user-${user.id}`).text()) ?? '';
}

export async function syntheticUserPausedShown(
  s: ProductHarness,
  observer: string,
  name: string
): Promise<boolean> {
  return (await directoryRow(s, observer, name)).includes('Paused');
}

export async function syntheticUserAvailableShown(
  s: ProductHarness,
  observer: string,
  name: string
): Promise<boolean> {
  return !(await syntheticUserPausedShown(s, observer, name));
}

export async function syntheticSessionEnded(
  s: ProductHarness,
  name: string
): Promise<boolean> {
  const actor = syntheticUserActor(name);
  await bringToFront(s, actor);
  return (await actorUi(s, actor)).get(Handles.accountSignIn).isVisible();
}
