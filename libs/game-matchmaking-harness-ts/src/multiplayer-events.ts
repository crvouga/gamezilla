import { acceptGameMatch } from '@libs/game-matchmaking-shared-ts/match-handoff';
import { OpponentRequested } from '@libs/game-matchmaking-shared-ts/opponent-requested';
import { scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { playerIdOf } from '@libs/harness-ts/identity';
import { authorizeAppMutation } from '@libs/permissions-shared-ts/authorize-app-mutation';
import type { MatchFormation } from '@pkgs/matchmaking-sql-shared-ts/match-pass';
import { readCurrent } from '@pkgs/matchmaking-sql-shared-ts/search-read';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { multiplayerClient } from './multiplayer-client';
import type { MultiplayerCommand } from './multiplayer-commands';
import { sendMultiplayerCommand } from './multiplayer-commands';
import {
  multiplayerFixture,
  multiplayerTransaction,
} from './multiplayer-fixtures-core';
import { chooseKnownSetups } from './multiplayer-setups';
import { multiplayerSpaceId } from './multiplayer-spaces';

/**
 * The downstream model controls when an upstream fact arrives. Its commands
 * run the real mutation bodies; asynchronous upstream requests remain due
 * after this finite history. Assembled scenarios exercise ordinary delivery.
 */
export const controlledMultiplayerCommand = scenarioAction({
  name: 'controlledMultiplayerCommand',
  act: async (s, actor: string, command: MultiplayerCommand) => {
    const { env, engine } = await multiplayerClient(s, actor);
    if (!engine.status.getSnapshot().online) {
      await Promise.resolve(sendMultiplayerCommand.act(s, actor, command));
      return;
    }
    const session = env
      .createAuthClient(env.server)
      .session.getSnapshot().session;
    if (session === null) return;
    const app = s.harness.composition.app;
    const mutation = (await app.mutations())[command.name];
    if (mutation === undefined)
      throw new Error(`Unknown command ${command.name}`);
    const parsed = await mutation.args['~standard'].validate({
      spaceId: (await multiplayerSpaceId(s, actor)) ?? 'no-space',
      ...command.args,
    });
    if (parsed.issues !== undefined)
      throw new Error('Invalid multiplayer command');
    await multiplayerFixture(s, actor, async (tx, serverEnv) => {
      const context = {
        tx,
        name: mutation.name,
        args: parsed.value,
        env: {
          ...serverEnv,
          ...(session.authenticatedAt === null
            ? {}
            : { authenticatedAtMs: session.authenticatedAt.getTime() }),
        },
        serverNow: serverEnv.now,
      };
      try {
        await authorizeAppMutation(context);
        await app.authorizeMutation(context);
        await s.harness.authorizeServerMutation()(context);
        await mutation.run(context, parsed.value);
      } catch (error) {
        if (!(error instanceof MutationError)) throw error;
      }
      const later = new Date(s.harness.clock.now() + 86_400_000).toISOString();
      await tx.run(sql`UPDATE outbox_events SET available_at = ${later}
          WHERE type = ${OpponentRequested.type} AND deleted_at IS NULL`);
      // The event write already created its deliveries, so they move too.
      await tx.run(sql`UPDATE outbox_deliveries SET available_at = ${later}
          WHERE processed_at IS NULL AND event_id IN (
            SELECT id FROM outbox_events
             WHERE type = ${OpponentRequested.type} AND deleted_at IS NULL
          )`);
      return [serverEnv.actorId];
    });
  },
});

/**
 * A published upstream fact, delivered to the production handoff handler,
 * which gives the matched game to the game its clock choice belongs to.
 * Like every pairing, it hands over a game ready to play: its people's
 * private setups are chosen.
 */
export const receiveMultiplayerMatch = scenarioAction<
  [fact: MatchFormation, firstIsWhite?: boolean]
>({
  name: 'receiveMultiplayerMatch',
  act: async (s, fact: MatchFormation, firstIsWhite = true) => {
    await receiveMatch(s, fact, firstIsWhite);
    await Promise.resolve(chooseKnownSetups.act(s, [...s.actors.keys()]));
  },
});

function receiveMatch(
  s: ProductHarness,
  fact: MatchFormation,
  firstIsWhite: boolean
) {
  return multiplayerTransaction(
    s,
    fact.participants[0]!.ownerId,
    async (tx) => {
      await acceptGameMatch(
        tx,
        fact,
        {
          nowMs: s.harness.clock.now(),
          tieBreak: () => firstIsWhite,
          createId: s.harness.server.createId,
        },
        s.harness.composition.app.turnGames
      );
      return fact.participants.map((p) => p.ownerId);
    }
  );
}

/** Translate people and accepted references only; never select opponents. */
export async function multiplayerMatchFact(
  s: Parameters<typeof playerIdOf>[0],
  matchId: string,
  people: readonly string[]
): Promise<MatchFormation> {
  const participants = [];
  for (const actor of people) {
    const ownerId = await playerIdOf(s, actor);
    if (ownerId === null) throw new Error(`Missing ${actor}'s account`);
    const current = await readCurrent(
      s.harness.serverSql.sqlClient,
      ownerId,
      s.harness.clock.now()
    );
    if (current?.result?.status !== 'waiting')
      throw new Error('An upstream match needs accepted waits');
    participants.push({
      id: current.participantId,
      ownerId,
      joinedAtMs: current.joinedAtMs,
      data: current.result.data,
      metadata: current.result.metadata ?? null,
    });
  }
  return { matchId, participants };
}
