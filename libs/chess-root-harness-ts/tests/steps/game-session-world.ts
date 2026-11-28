// regression: chess-session-harness-missing-mode
import { CHESS_GAME_ID } from '@libs/chess-root-harness-ts/chess-playable';
import { prepareNamedFriend } from '@libs/friends-harness-ts/setup-friend-request';
import { openGameSessions } from '@libs/game-session-harness-ts/game-navigation';
import {
  joinGameSessions,
  joinGameSessionsAsGuest,
} from '@libs/game-session-harness-ts/game-session-lineup';
import type {
  GameSessionAction,
  GameSessionShown,
} from '@libs/game-session-harness-ts/game-session-screen';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import { configureGameSessionChoice } from '@libs/game-session-harness-ts/game-session-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { focusActor } from '@libs/harness-ts/shell-actions';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import {
  createSpace,
  reopenSpaceLink,
} from '@libs/spaces-harness-ts/space-actions';
import {
  activeSpaceVisible,
  readSpaceLink,
} from '@libs/spaces-harness-ts/spaces-ui-reads';

type CustomWorld = Pick<HarnessWorld, 's' | 'memo'>;

export function customHost(w: CustomWorld): string {
  return String(
    w.memo.get('custom-host') ?? w.memo.get('spaceHost') ?? 'alice'
  );
}
/** The people this scenario put in the space. */
function customMembers(w: CustomWorld): Set<string> {
  const members = w.memo.get('custom-members');
  if (members instanceof Set) return members as Set<string>;
  const created = new Set<string>();
  w.memo.set('custom-members', created);
  return created;
}
export function customPeople(w: CustomWorld): Map<string, string> {
  const people = w.memo.get('custom-people');
  if (people instanceof Map) return people as Map<string, string>;
  const created = new Map<string, string>();
  w.memo.set('custom-people', created);
  return created;
}

function onStage(s: ProductHarness, actor: string): boolean {
  return s.actors.has(actor);
}

/**
 * Someone a scenario has not met yet arrives with a named free account (guests,
 * free accounts and Plus members have the same Game Sessions), so they can also
 * be found and blocked; a guest stays a guest.
 */
async function arrive(
  w: CustomWorld,
  actor: string,
  guest: boolean
): Promise<void> {
  if (!guest && !(await w.s.read(onStage, actor)))
    await prepareNamedFriend(w.s, actor);
  await w.s.apply(focusActor, actor);
}

export async function customSpace(
  w: CustomWorld,
  host = customHost(w),
  others: readonly string[] = [],
  options: { readonly guests?: boolean } = {}
): Promise<void> {
  await arrive(w, host, false);
  if (!(await w.s.read(activeSpaceVisible, host)))
    await w.s.apply(createSpace, host);
  const link = await w.s.read(readSpaceLink, host);
  if (link === null) throw new Error(`${host} has no space link`);
  w.memo.set('custom-host', host);
  w.memo.set('custom-link', link);
  w.memo.set('spaceHost', host);
  w.memo.set('spaceLink', link);
  await w.s.apply(openGameSessions, host, CHESS_GAME_ID);
  const hostProbe = await w.s.read(readGameSessionScreen, host);
  if (hostProbe === null) throw new Error(`${host} has no game screen`);
  customPeople(w).set(host, hostProbe.me);
  customMembers(w).add(host);
  for (const other of others) {
    await arrive(w, other, options.guests === true);
    await w.s.apply(
      options.guests === true ? joinGameSessionsAsGuest : joinGameSessions,
      CHESS_GAME_ID,
      host,
      other
    );
    const probe = await w.s.read(readGameSessionScreen, other);
    if (probe === null) throw new Error(`${other} has no game screen`);
    customPeople(w).set(other, probe.me);
    customMembers(w).add(other);
  }
}

export async function customFact(
  w: CustomWorld,
  actor: string,
  input: GameSessionAction
): Promise<void> {
  await w.s.apply(configureGameSessionChoice, actor, input);
  if (input.operation === 'create')
    w.memo.set('custom-created-id', (await gameSession(w)).id);
}
export async function gameSession(
  w: CustomWorld,
  actor?: string
): Promise<GameSessionShown> {
  const person = actor ?? customHost(w);
  await customScreen(w, person);
  const game = (await w.s.read(readGameSessionScreen, person))?.current;
  if (game === null || game === undefined)
    throw new Error(`${actor} sees no game`);
  return game;
}
export function customPerson(w: CustomWorld, actor: string): string {
  const id = customPeople(w).get(actor);
  if (id === undefined)
    throw new Error(`${actor} has no recorded member identity`);
  return id;
}

async function customScreen(w: CustomWorld, actor: string): Promise<void> {
  if ((await w.s.read(readGameSessionScreen, actor)) !== null) return;
  await w.s.apply(reopenSpaceLink, actor, String(w.memo.get('custom-link')));
  await w.s.apply(openGameSessions, actor, CHESS_GAME_ID);
}

export async function customDefault(
  w: CustomWorld,
  host: string
): Promise<void> {
  await customSpace(w, host, host === 'bob' ? ['alice'] : ['bob']);
  await customFact(w, host, { operation: 'create', mode: 'vs-human' });
}
export async function customHumans(
  w: CustomWorld,
  args: { host: string; white: string; black: string; active?: boolean }
): Promise<void> {
  const { host, white, black } = args;
  await customSpace(w, host, [
    ...new Set([white, black].filter((actor) => actor !== host)),
  ]);
  await customFact(w, host, { operation: 'create', mode: 'vs-human' });
  await customFact(w, host, { operation: 'open', side: 'white' });
  for (const [side, actor] of [
    ['white', white],
    ['black', black],
  ] as const) {
    await customFact(w, host, {
      operation: 'invite',
      side,
      person: customPerson(w, actor),
    });
    await customFact(w, actor, { operation: 'accept', side });
  }
  if (args.active) await customStart(w);
}
export async function customStart(w: CustomWorld): Promise<void> {
  const host = customHost(w);
  const game = await gameSession(w);
  for (const side of ['white', 'black'] as const) {
    if (game[side].kind !== 'person') continue;
    if (game.ready.includes(side)) continue;
    const person = [...customPeople(w)].find(
      ([, id]) => id === game[side].person
    )?.[0];
    if (person === undefined) throw new Error(`no device for ${side}`);
    await customFact(w, person, { operation: 'ready' });
  }
  await customFact(w, host, { operation: 'start' });
  w.memo.set('custom-started', await gameSession(w));
}
