import { expect, test } from 'bun:test';
import {
  findingAnOpponentHandles,
  findingAnOpponentStep,
  GAME_SESSION_CONTENT,
  lookTowardsFindingAnOpponent,
  tapWayIn,
} from '@libs/game-matchmaking-harness-ts/opponent-seeking';
import { present } from '@libs/game-matchmaking-harness-ts/present-value';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const GAME = 'any-game';

// regression: finding-opponent-leaves-game-back-confirmation
test('a game Back confirmation must be canceled before arrival', () => {
  const visible = new Set([
    GAME_SESSION_CONTENT,
    Handles.navBack,
    'game-back-stay',
  ]);
  expect(findingAnOpponentStep(visible, GAME, false)).toBe('game-back-stay');
});

// regression: ended-space-multiplayer-show
test('a stopped space is the arrival, even though Back is also on screen', () => {
  const ended = new Set([
    Handles.navBack,
    'status-current-user',
    Handles.spaceStopped,
  ]);
  expect(findingAnOpponentStep(ended, GAME, true)).toBe('arrived');
  expect(findingAnOpponentStep(ended, GAME, false)).toBe('nowhere');
  expect(
    findingAnOpponentStep(new Set([Handles.spaceNotFound]), GAME, true)
  ).toBe('arrived');
  expect(findingAnOpponentStep(new Set([Handles.navBack]), GAME, true)).toBe(
    Handles.navBack
  );
  expect(
    findingAnOpponentStep(new Set([Handles.gameMenu(GAME)]), GAME, true)
  ).toBe(Handles.gameMenu(GAME));
  expect(
    findingAnOpponentStep(
      new Set([Handles.gameMenu(GAME), 'multiplayer-find']),
      GAME,
      false
    )
  ).toBe('arrived');
});

test('a place opened within finding an opponent is the arrival, never a Back to press', () => {
  const opened = new Set([Handles.navBack, 'multiplayer-screen']);
  expect(findingAnOpponentStep(opened, GAME, false)).toBe('arrived');
  expect(findingAnOpponentStep(opened, GAME, true)).toBe('arrived');
});

test('a space held on a game session under way is as far as finding an opponent goes', () => {
  const held = new Set([GAME_SESSION_CONTENT]);
  expect(findingAnOpponentStep(held, GAME, false)).toBe('arrived');
  expect(findingAnOpponentStep(held, GAME, true)).toBe('arrived');
  expect(
    findingAnOpponentStep(
      new Set([GAME_SESSION_CONTENT, Handles.navBack]),
      GAME,
      false
    )
  ).toBe(Handles.navBack);
});

// regression: finding-opponent-leaves-loading-space
test('a new device stays in the space while its games load under the Back button', () => {
  expect(findingAnOpponentHandles(GAME)).toContain(Handles.spaceLoading);
  const loading = new Set([Handles.navBack, Handles.spaceLoading]);
  expect(findingAnOpponentStep(loading, GAME, false)).toBeNull();
});

// regression: finding-opponent-leaves-join-preview
test('a second device waits in the join preview and enters when Join appears', () => {
  const preview = new Set<string>([Handles.spaceJoinPrompt, Handles.navBack]);
  expect(findingAnOpponentHandles(GAME)).toContain(Handles.spaceJoinPrompt);
  expect(findingAnOpponentHandles(GAME)).toContain(Handles.spaceJoin);
  expect(findingAnOpponentStep(preview, GAME, false)).toBeNull();
  preview.add(Handles.spaceJoin);
  expect(findingAnOpponentStep(preview, GAME, false)).toBe(Handles.spaceJoin);
  preview.add(Handles.spaceNotFound);
  expect(findingAnOpponentStep(preview, GAME, false)).toBe('nowhere');
});

// regression: second-device-join-gone-before-tap
test('a way in that goes before the tap lands is looked at again, not a failure', async () => {
  const gone = {
    tap: () => Promise.reject(new Error('Timed out waiting for space-join')),
    isVisible: () => Promise.resolve(false),
  };
  const showing = (node: typeof gone) => ({ get: () => node });
  const noNavBack = () => Promise.reject(new Error('navBack was not expected'));
  await tapWayIn(showing(gone), Handles.spaceJoin, noNavBack);
  const stuck = {
    tap: () => Promise.reject(new Error('Timed out waiting for space-join')),
    isVisible: () => Promise.resolve(true),
  };
  await expect(
    tapWayIn(showing(stuck), Handles.spaceJoin, noNavBack)
  ).rejects.toThrow('space-join');
});

function changingDuringLook(
  before: ReadonlySet<string>,
  after: ReadonlySet<string>,
  reads: number
) {
  let read = 0;
  return {
    get: (handle: string) => ({
      isVisible: () => {
        const shown = read < reads ? before : after;
        read += 1;
        return Promise.resolve(shown.has(handle));
      },
      attribute: () => Promise.resolve(null),
    }),
  };
}

// regression: second-device-back-read-before-space-loading
test("a second device's space that shows itself during a look is never left by its Back", async () => {
  const space = [
    new Set<string>(),
    new Set<string>([Handles.navBack, Handles.spaceLoading]),
    new Set<string>([Handles.navBack, Handles.spaceJoinPrompt]),
    new Set<string>([
      Handles.navBack,
      Handles.spaceJoinPrompt,
      Handles.spaceJoin,
    ]),
    new Set<string>([Handles.navBack, 'multiplayer-screen']),
  ];
  const handles = findingAnOpponentHandles(GAME).length;
  for (let shown = 1; shown < space.length; shown += 1)
    for (let reads = 0; reads <= handles; reads += 1) {
      const look = await lookTowardsFindingAnOpponent(
        changingDuringLook(
          present(space[shown - 1], 'space[shown - 1]'),
          present(space[shown], 'space[shown]'),
          reads
        ),
        GAME,
        false
      );
      expect({ shown, reads, step: look.step }).not.toMatchObject({
        step: Handles.navBack,
      });
    }
});
