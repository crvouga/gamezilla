import {
  actorUi,
  ensureActor,
  pollUntil,
  scenarioAction,
} from '@libs/harness-ts/actor-ui';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorEmail, signedInAccountOf } from '@libs/harness-ts/identity';
import { bringToFront } from '@libs/harness-ts/observations';
import { runScopedUsername } from '@libs/harness-ts/run-scope';
import { backToTabs } from '@libs/harness-ts/shell-actions';
import type { OnlineNowFilter } from '@libs/observatory-shared-ts/live-session';
import {
  liveWatchPath,
  OBSERVATORY_PATH,
} from '@libs/observatory-shared-ts/observatory-routes';
import { present } from '@pkgs/assert-root-shared-ts/present';
import sql from '@pkgs/sql-root-shared-ts/sql';

const ONLINE_MS = 15_000;

function actorOf(name: string): string {
  return name.toLowerCase();
}

const usernamesSeen = new WeakMap<ProductHarness, Map<string, string>>();

async function usernameOf(s: ProductHarness, name: string): Promise<string> {
  const actor = actorOf(name);
  const seen = usernamesSeen.get(s) ?? new Map<string, string>();
  usernamesSeen.set(s, seen);
  const accountId = s.actors.has(actor)
    ? await signedInAccountOf(s, actor)
    : null;
  if (accountId !== null) {
    const rows = await s.harness.serverSql.sqlClient.query(
      sql<{
        username: string | null;
      }>`SELECT username FROM profile WHERE id = ${accountId} AND deleted_at IS NULL`
    );
    const username = rows[0]?.username;
    if (typeof username === 'string' && username.length > 0)
      seen.set(actor, username);
  }
  return seen.get(actor) ?? runScopedUsername(s, actor);
}

async function heartbeatReceived(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  const accountId = await signedInAccountOf(s, actor);
  if (accountId === null) return false;
  const rows = await s.harness.serverSql.sqlClient.query(sql<{ id: string }>`
    SELECT id FROM population_live_sessions
    WHERE account_id = ${accountId} AND deleted_at IS NULL`);
  return rows.length > 0;
}

const OPEN_MS = 10_000;

export const openUserObservatory = scenarioAction({
  name: 'openUserObservatory',
  act: async (s, actor: string) => {
    const ui = await actorUi(s, actor);
    await present(s.actors.get(actor), 's.actors.get(actor)').openLink(
      OBSERVATORY_PATH
    );
    await s.session.waitForIdle();
    const onlineNow = ui.get('observatory-online-now');
    const shown = await pollUntil(
      s,
      async () => {
        if (await onlineNow.isVisible()) return 'hub';
        if (await ui.get('observatory-denied').isVisible()) return 'denied';
        return null;
      },
      { maxMs: OPEN_MS, description: 'the User Observatory or its refusal' }
    );
    if (shown !== 'hub') return;
    await onlineNow.tap();
    await s.session.waitForIdle();
  },
});

export async function observatoryDenied(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  return (
    (await ui.get('observatory-denied').isVisible()) ||
    (await ui.get('observatory-watch-denied').isVisible())
  );
}

export const openPersonApp = scenarioAction({
  name: 'openPersonApp',
  act: async (s, actor: string) => {
    await ensureActor(s, actor);
    if ((await signedInAccountOf(s, actor)) === null)
      await Promise.resolve(signInWithGoogle.act(s, actor));
    await Promise.resolve(backToTabs.act(s, actor));
    await pollUntil(
      s,
      async () => ((await heartbeatReceived(s, actor)) ? true : null),
      { maxMs: ONLINE_MS, description: `${actor}'s app is online now` }
    );
    await usernameOf(s, actor);
  },
});

export const closePersonApp = scenarioAction({
  name: 'closePersonApp',
  act: async (s, actor: string) => {
    await usernameOf(s, actor);
    await s.runtime.restartActor(actor);
    await s.session.waitForIdle();
    const remaining = s.actors.keys().next().value;
    if (remaining !== undefined) await bringToFront(s, remaining);
  },
});

export const showOnlyOnlineNow = scenarioAction({
  name: 'showOnlyOnlineNow',
  act: async (s, observer: string, filter: OnlineNowFilter) => {
    const ui = await actorUi(s, observer);
    await bringToFront(s, observer);
    await ui.get(`online-now-filter-${filter}`).tap();
    await s.session.waitForIdle();
  },
});

export async function onlineNowRow(
  s: ProductHarness,
  observer: string,
  name: string
): Promise<string | null> {
  await bringToFront(s, observer);
  const row = (await actorUi(s, observer)).get(
    `online-now-row-${await usernameOf(s, name)}`
  );
  return (await row.isVisible()) ? ((await row.text()) ?? '') : null;
}

export async function controlPanelOffered(
  s: ProductHarness,
  observer: string,
  name: string
): Promise<boolean> {
  await bringToFront(s, observer);
  const ui = await actorUi(s, observer);
  const shown = ui.get('live-watch-name');
  if (!(await shown.isVisible())) return false;
  const watched = (await shown.text())?.trim().toLowerCase();
  if (watched !== (await usernameOf(s, name)).toLowerCase()) return false;
  return ui.get('live-watch-control-panel').isVisible();
}

async function liveSessionOf(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  const accountId = await signedInAccountOf(s, actorOf(actor));
  const rows = await s.harness.serverSql.sqlClient.query(sql<{ id: string }>`
    SELECT id FROM population_live_sessions
    WHERE account_id = ${accountId ?? ''} AND deleted_at IS NULL`);
  return rows[0]?.id ?? null;
}

export const watchLive = scenarioAction({
  name: 'watchLive',
  act: async (s, watcher: string, target: string) => {
    await Promise.resolve(openUserObservatory.act(s, watcher));
    const ui = await actorUi(s, watcher);
    const row = ui.get(`online-now-row-${await usernameOf(s, target)}`);
    await row.wait('visible', { timeoutMs: ONLINE_MS }).catch(() => undefined);
    if (await row.isVisible()) await row.tap();
    await s.session.waitForIdle();
    if (await ui.get('live-watch-place').isVisible()) return;
    const session = await liveSessionOf(s, target);
    if (session === null) throw new Error(`${target} is not online now`);
    await present(s.actors.get(watcher), 's.actors.get(watcher)').openLink(
      liveWatchPath(session)
    );
    await s.session.waitForIdle();
  },
});

export async function watchedPlace(
  s: ProductHarness,
  watcher: string
): Promise<string | null> {
  await bringToFront(s, watcher);
  const place = (await actorUi(s, watcher)).get('live-watch-place');
  return (await place.isVisible()) ? ((await place.text()) ?? '') : null;
}

export async function watchedScreen(
  s: ProductHarness,
  watcher: string
): Promise<string | null> {
  await bringToFront(s, watcher);
  const mirror = (await actorUi(s, watcher)).get('live-watch-screen');
  return (await mirror.isVisible()) ? mirror.attribute('srcdoc') : null;
}

export async function watchEndedShown(
  s: ProductHarness,
  watcher: string
): Promise<boolean> {
  await bringToFront(s, watcher);
  return (await actorUi(s, watcher)).get('live-watch-ended').isVisible();
}

export async function emailOf(
  s: ProductHarness,
  actor: string
): Promise<string> {
  return actorEmail(s, actor);
}
