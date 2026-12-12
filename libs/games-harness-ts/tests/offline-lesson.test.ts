import { expect, test } from 'bun:test';
import { pickGame } from '@libs/game-session-harness-ts/game-navigation';
import { restartApp, restoreNetwork } from '@libs/harness-ts/actions';
import { actorUi } from '@libs/harness-ts/actor-ui';
import {
  signInWithGoogle,
  signInWithGoogleAsAccount,
} from '@libs/harness-ts/auth-actions';
import { actorLocalSql } from '@libs/harness-ts/identity';
import { cutConnection, otherDevice } from '@libs/harness-ts/platform';
import {
  returnToOwnSpace,
  startSpace,
} from '@libs/spaces-harness-ts/space-actions';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { openConformanceHarness } from './conformance-world';

test('a lesson finished without a network survives restart and reaches another device after repeated reconnect', async () => {
  await using s = await openConformanceHarness();
  const actor = 'alice';
  const other = otherDevice(actor);
  await s.apply(signInWithGoogle, actor);
  await s.apply(startSpace, actor);
  await cutConnection({ s }, actor);
  await s.apply(pickGame, actor, 'chess');
  const ui = await s.read(actorUi, actor);
  await ui.get('game-choice-how-to-play').tap();
  await ui.get('practice-lesson-3').tap();
  await ui.get('practice-board-square-g1').expect.visible();
  await ui.get('practice-board-square-g1').key('enter');
  await ui.get('practice-board-square-f3').key('enter');
  await ui.get('practice-syllabus').tap();
  await ui.get('practice-lesson-3').expect.text('Completed', { exact: false });
  await s.apply(restartApp, actor);
  await s.apply(returnToOwnSpace, actor);
  const reopened = await s.read(actorUi, actor);
  await s.advanceTime(1000);
  if (await reopened.get(Handles.gameMenu('chess')).isVisible())
    await reopened.get(Handles.gameMenu('chess')).tap();
  await s.advanceTime(500);
  if (!(await reopened.get('practice-lesson-3').isVisible()))
    await reopened.get('game-choice-how-to-play').tap();
  await reopened
    .get('practice-lesson-3')
    .expect.text('Completed', { exact: false });
  await s.apply(restoreNetwork);
  await s.advanceTime(5000);
  await cutConnection({ s }, actor);
  await s.apply(restoreNetwork);
  await s.apply(signInWithGoogleAsAccount, other, actor);
  const rows = await s.until(
    async (world) => {
      const db = actorLocalSql(world, other);
      if (!db) return [];
      return db.query(
        sql<{
          lesson_id: string;
        }>`SELECT lesson_id FROM game_lesson_completions WHERE game_id = 'chess' AND deleted_at IS NULL`
      );
    },
    { maxMs: 30000, pred: (saved) => saved.length > 0 }
  );
  expect(rows.map((row) => row.lesson_id)).toEqual(['develop-a-knight']);
}, 120_000);
