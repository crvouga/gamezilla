import { expect, test } from 'bun:test';
import { findOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-opponent-mutation';
import { declineMultiplayerRematchMutation } from '@libs/game-matchmaking-shared-ts/multiplayer-rematch-mutations';
import { playMultiplayerMoveMutation } from '@libs/game-matchmaking-shared-ts/play-multiplayer-move-mutation';
import { settleMultiplayerClockMutation } from '@libs/game-matchmaking-shared-ts/settle-multiplayer-clock-mutation';
import { stopFindingOpponentMutation } from '@libs/game-matchmaking-shared-ts/stop-finding-opponent-mutation';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  CURRENT_CONTROL,
  deviceControlFixture,
  OLD_CONTROL,
} from './device-control-fixture';

const MOVE = {
  spaceId: 'own-space',
  gameId: 'four-people',
  requestId: 'move',
  revision: 0,
  uci: 'step',
};
const REFUSED = 'Use this device before changing the game.';

test('a delayed old-token move is rejected after transfer; current proof succeeds and its receipt survives another transfer', async () => {
  const f = await deviceControlFixture();
  try {
    const delayed = { ...MOVE, spaceControl: { ...OLD_CONTROL } };
    f.transfer();
    await expect(f.run(playMultiplayerMoveMutation, delayed)).rejects.toThrow(
      REFUSED
    );
    await expect(f.run(playMultiplayerMoveMutation, MOVE)).rejects.toThrow(
      REFUSED
    );
    expect((await f.game())?.revision).toBe(0);
    const accepted = { ...MOVE, spaceControl: CURRENT_CONTROL };
    await f.run(playMultiplayerMoveMutation, accepted);
    expect((await f.game())?.revision).toBe(1);
    f.transfer({ clientId: 'phone', token: 'third' });
    const reads = f.reads.length;
    await f.run(playMultiplayerMoveMutation, accepted);
    expect((await f.game())?.revision).toBe(1);
    expect(f.reads.length).toBe(reads);
    expect(f.reads.every((topic) => topic === 'space:own-space')).toBe(true);
    await expect(
      f.run(playMultiplayerMoveMutation, {
        ...delayed,
        requestId: 'old-token-after-returning-to-phone',
      })
    ).rejects.toThrow(REFUSED);
  } finally {
    await f.db.disconnect();
  }
});

test('clock settlement remains available without controller proof', async () => {
  const f = await deviceControlFixture();
  try {
    f.transfer();
    await f.run(settleMultiplayerClockMutation, MOVE);
    expect((await f.game())?.outcome).toBe('ongoing');
    expect(f.reads).toEqual([]);
  } finally {
    await f.db.disconnect();
  }
});

test('old search requests are fenced and successful search receipts replay after transfer', async () => {
  const f = await deviceControlFixture();
  try {
    await f.db.run(sql`UPDATE chess_multiplayer_games SET outcome = 'aborted'`);
    const args = {
      spaceId: 'own-space',
      requestId: 'find',
      timeControl: 'four-seat-reference/5+0',
      spaceControl: OLD_CONTROL,
    };
    f.transfer();
    await expect(f.run(findOpponentMutation, args)).rejects.toThrow(REFUSED);
    await f.run(findOpponentMutation, {
      ...args,
      spaceControl: CURRENT_CONTROL,
    });
    f.transfer({ clientId: 'phone', token: 'third' });
    await f.run(findOpponentMutation, {
      ...args,
      spaceControl: CURRENT_CONTROL,
    });
    expect(
      await f.db.query(
        sql<{
          id: string;
        }>`SELECT id FROM matchmaking_waiting WHERE deleted_at IS NULL`
      )
    ).toHaveLength(1);
  } finally {
    await f.db.disconnect();
  }
});

test('search cancellation checks the owning space, rejects missing/stale proof and replays accepted receipts', async () => {
  const f = await deviceControlFixture();
  try {
    await f.db.run(sql`INSERT INTO matchmaking_waiting (id, owner_id, formulas, joined_at)
      VALUES ('search', ${f.env.actorId}, '[]', ${f.env.now().getTime()})`);
    await f.db.run(sql`INSERT INTO matchmaking_owners (id, current_id, available)
      VALUES (${f.env.actorId}, 'search', ${true})`);
    const args = { requestId: 'stop', searchId: 'search' };
    f.transfer();
    await expect(f.run(stopFindingOpponentMutation, args)).rejects.toThrow(
      REFUSED
    );
    await expect(
      f.run(stopFindingOpponentMutation, {
        ...args,
        spaceId: 'own-space',
        spaceControl: OLD_CONTROL,
      })
    ).rejects.toThrow(REFUSED);
    await expect(
      f.run(stopFindingOpponentMutation, {
        ...args,
        spaceId: 'other-space',
        spaceControl: CURRENT_CONTROL,
      })
    ).rejects.toThrow(REFUSED);
    const accepted = {
      ...args,
      spaceId: 'own-space',
      spaceControl: CURRENT_CONTROL,
    };
    await f.run(stopFindingOpponentMutation, accepted);
    f.transfer({ clientId: 'phone', token: 'third' });
    await f.run(stopFindingOpponentMutation, accepted);
    expect(
      await f.db.query(
        sql<{
          id: string;
        }>`SELECT id FROM matchmaking_waiting WHERE deleted_at IS NULL`
      )
    ).toEqual([]);
  } finally {
    await f.db.disconnect();
  }
});

test('rematch answers reject stale proof and proof from another account space', async () => {
  const f = await deviceControlFixture();
  try {
    await f.db.run(
      sql`UPDATE chess_multiplayer_games SET outcome = 'white', rematch_offer_by = 'bob'`
    );
    const args = { ...MOVE, spaceControl: OLD_CONTROL };
    f.transfer();
    await expect(
      f.run(declineMultiplayerRematchMutation, args)
    ).rejects.toThrow(REFUSED);
    await expect(
      f.run(declineMultiplayerRematchMutation, {
        ...args,
        spaceId: 'other-space',
        spaceControl: CURRENT_CONTROL,
      })
    ).rejects.toThrow(REFUSED);
    expect((await f.game())?.rematch_offer_by).toBe('bob');
    await f.run(declineMultiplayerRematchMutation, {
      ...args,
      spaceControl: CURRENT_CONTROL,
    });
    expect((await f.game())?.rematch_offer_by).toBe('');
  } finally {
    await f.db.disconnect();
  }
});
