import { expect } from 'bun:test';
import { CHESS_GAME_ID } from '@libs/chess-root-harness-ts/chess-playable';
import {
  otherPuzzleEnvironmentUnchanged,
  prepareOtherPuzzleEnvironment,
} from '@libs/chess-root-harness-ts/puzzle-import-environments';
import { preparePuzzleImport } from '@libs/chess-root-harness-ts/puzzle-import-setup';
import {
  chooseBrokenUpdates,
  followPuzzleImport,
  inspectPuzzleImport,
  readEnvironmentPuzzleImport,
  startPuzzleLoading,
  stopPuzzleLoading,
  untilPuzzleImport,
} from '@libs/chess-root-harness-ts/puzzle-import-ui';
import { openLoaderPlace } from '@libs/chess-root-harness-ts/puzzle-loader-places';
import { followPuzzleStopChoice } from '@libs/chess-root-harness-ts/puzzle-stop-choice';
import {
  advanceCatalogueLoad,
  failCatalogueLoad,
  finishCatalogueLoad,
  joinPuzzleTeam,
  readCataloguePool,
} from '@libs/game-session-harness-ts/catalogue-load';
import {
  openGamePuzzles,
  readPuzzleState,
} from '@libs/game-session-harness-ts/puzzle-screen';
import { partition, restoreActorConnection } from '@libs/harness-ts/actions';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { Given, Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import {
  createSpace,
  reopenSpaceLink,
} from '@libs/spaces-harness-ts/space-actions';
import { readSpaceLink } from '@libs/spaces-harness-ts/spaces-ui-reads';

const BASELINE = 'puzzle-management:baseline';
async function onTeam(w: HarnessWorld, actor: Actor) {
  await w.s.apply(signInWithGoogle, actor);
  await w.s.apply(joinPuzzleTeam, actor);
  w.memo.set(BASELINE, await w.s.read(readCataloguePool));
  await w.s.apply(createSpace, actor);
  w.memo.set(
    'puzzle-management:solver-space',
    await w.s.read(readSpaceLink, actor)
  );
  await w.s.apply(followPuzzleImport, actor);
  await untilPuzzleImport(w.s, actor, {
    pred: (view) => !view.denied,
    maxMs: 15000,
  });
}
async function ongoing(w: HarnessWorld) {
  await w.s.apply(preparePuzzleImport);
}
Given('{actor} is on the team for this environment', onTeam);
Given(
  '{actor} is signed in and not on the team for this environment',
  async (w, actor: Actor) => {
    await w.s.apply(signInWithGoogle, actor);
    w.memo.set(BASELINE, await w.s.read(readCataloguePool));
    await w.s.apply(followPuzzleImport, actor);
  }
);
Given('this environment is ready to add puzzles', async (w) => {
  expect((await inspectPuzzleImport(w.s)).status).toBe('ready');
});
Given('this environment is adding puzzles', ongoing);
Given('this environment finished adding puzzles', async (w) => {
  await ongoing(w);
  await w.s.apply(finishCatalogueLoad);
});
Given('this environment failed to add puzzles', async (w) => {
  await ongoing(w);
  await w.s.apply(failCatalogueLoad);
});
Given('this environment stopped adding puzzles', async (w) => {
  await ongoing(w);
  await w.s.apply(stopPuzzleLoading, 'alice');
});
Given(
  'this environment has added some puzzles and is adding more',
  async (w) => {
    await ongoing(w);
    await w.s.apply(advanceCatalogueLoad);
  }
);
Given(
  'the chosen puzzles are broken updates of the earlier puzzles',
  async (w) => {
    await w.s.apply(chooseBrokenUpdates);
  }
);
Given(
  'adding puzzles finished while {actor} was offline',
  async (w, actor: Actor) => {
    await ongoing(w);
    await w.s.apply(partition, actor);
    await w.s.apply(finishCatalogueLoad);
  }
);
Given(
  'some puzzles were added while {actor} was offline',
  async (w, actor: Actor) => {
    await ongoing(w);
    await w.s.apply(partition, actor);
    await w.s.apply(advanceCatalogueLoad);
  }
);
Given(
  'adding puzzles stopped while {actor} was offline',
  async (w, actor: Actor) => {
    await ongoing(w);
    await w.s.apply(signInWithGoogle, 'bob');
    await w.s.apply(joinPuzzleTeam, 'bob');
    await w.s.apply(followPuzzleImport, 'bob');
    await w.s.apply(partition, actor);
    await w.s.apply(stopPuzzleLoading, 'bob');
  }
);
When('{actor} adds puzzles to this environment', async (w, actor: Actor) => {
  await w.s.apply(startPuzzleLoading, actor);
  await w.s.apply(advanceCatalogueLoad);
});
When(
  '{actor} tries to add puzzles to this environment',
  async (w, actor: Actor) => {
    await w.s.apply(startPuzzleLoading, actor);
  }
);
When(
  '{actor} adds these puzzles again to this environment',
  async (w, actor: Actor) => {
    await w.s.apply(startPuzzleLoading, actor);
    await w.s.apply(finishCatalogueLoad);
  }
);
When(
  '{actor} tries to stop adding puzzles to this environment',
  async (w, actor: Actor) => {
    await w.s.apply(stopPuzzleLoading, actor);
  }
);
When(
  '{actor} follows adding puzzles to this environment',
  async (w, actor: Actor) => {
    await w.s.apply(followPuzzleStopChoice, actor);
  }
);
When('this environment adds some of the puzzles', async (w) => {
  await w.s.apply(advanceCatalogueLoad);
});
When('this environment finishes adding puzzles', async (w) => {
  await w.s.apply(finishCatalogueLoad);
});
When('this environment fails to add puzzles', async (w) => {
  await w.s.apply(failCatalogueLoad);
});
When("{actor}'s device comes back online", async (w, actor: Actor) => {
  await w.s.apply(restoreActorConnection, actor);
});
Then(
  '{actor} sees that this environment is adding puzzles',
  async (w, actor: Actor) => {
    expect((await inspectPuzzleImport(w.s, actor)).status).toBe('adding');
  }
);
Then(
  '{actor} sees that this environment stopped adding puzzles',
  async (w, actor: Actor) => {
    expect(
      (
        await untilPuzzleImport(w.s, actor, {
          pred: (view) => view.status === 'stopped',
          maxMs: 15000,
        })
      ).status
    ).toBe('stopped');
  }
);
Then('this environment is still adding puzzles', async (w) => {
  await w.s.apply(openLoaderPlace, 'alice', 'load');
  expect((await w.s.read(readEnvironmentPuzzleImport)).status).toBe('adding');
});
Then('this environment is not adding puzzles', async (w) => {
  expect((await inspectPuzzleImport(w.s)).status).not.toBe('adding');
});
Then(
  '{actor} is told only the team can add or stop adding puzzles',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleImport(w.s, actor)).toMatchObject({
      denied: true,
      denialText: expect.stringContaining('Only the puzzle team'),
    });
  }
);
Then(
  '{actor} is told this environment is already adding puzzles',
  async (w, actor: Actor) => {
    // While puzzles are being added the hub's one command is Stop: adding
    // more is not offered at all.
    expect(await inspectPuzzleImport(w.s, actor)).toMatchObject({
      status: 'adding',
      startOffered: false,
      stopOffered: true,
    });
  }
);
Then('{actor} is offered to stop adding puzzles', async (w, actor: Actor) => {
  expect((await inspectPuzzleImport(w.s, actor)).stopOffered).toBe(true);
});
Then(
  '{actor} is not offered to stop adding puzzles',
  async (w, actor: Actor) => {
    expect((await inspectPuzzleImport(w.s, actor)).stopOffered).toBe(false);
  }
);
Then(
  '{actor} is told a connection is needed to add puzzles',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleImport(w.s, actor)).toMatchObject({
      offline: true,
      startDisabled: true,
    });
  }
);
Then(
  '{actor} is told a connection is needed to stop adding puzzles',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleImport(w.s, actor)).toMatchObject({
      offline: true,
      stopDisabled: true,
    });
  }
);
Then('{actor} sees how many puzzles were added', async (w, actor: Actor) => {
  expect(
    (
      await untilPuzzleImport(w.s, actor, {
        pred: (view) => view.added === 3,
        maxMs: 15000,
      })
    ).added
  ).toBe(3);
});
Then('{actor} sees how many puzzles were broken', async (w, actor: Actor) => {
  expect(
    (
      await untilPuzzleImport(w.s, actor, {
        pred: (view) => view.broken === 2,
        maxMs: 15000,
      })
    ).broken
  ).toBe(2);
});
Then(
  '{actor} sees {int} puzzles added and {int} broken puzzles',
  async (w, actor: Actor, added: number, broken: number) => {
    expect(
      await untilPuzzleImport(w.s, actor, {
        pred: (view) => view.added === added && view.broken === broken,
        maxMs: 15000,
      })
    ).toMatchObject({
      added,
      broken,
    });
  }
);
Then(
  '{actor} sees {int} puzzles added and {int} puzzles updated',
  async (w, actor: Actor, added: number, updated: number) => {
    expect(await inspectPuzzleImport(w.s, actor)).toMatchObject({
      added,
      updated,
    });
  }
);
Then(
  '{actor} sees {int} puzzles updated and {int} broken puzzles',
  async (w, actor: Actor, updated: number, broken: number) => {
    expect(await inspectPuzzleImport(w.s, actor)).toMatchObject({
      updated,
      broken,
    });
  }
);
Then(
  '{actor} is told adding puzzles failed and why',
  async (w, actor: Actor) => {
    expect(await inspectPuzzleImport(w.s, actor)).toMatchObject({
      status: 'failed',
      error: expect.stringContaining('incomplete'),
    });
  }
);
Then("this environment's puzzle pool holds the added puzzles", async (w) => {
  expect((await inspectPuzzleImport(w.s)).poolSize).toBe(
    Number(w.memo.get(BASELINE)) + 3
  );
});
Then('the puzzles already added remain available to solvers', async (w) => {
  expect((await inspectPuzzleImport(w.s)).poolSize).toBe(
    Number(w.memo.get(BASELINE)) + 3
  );
  await w.s.apply(
    reopenSpaceLink,
    'alice',
    String(w.memo.get('puzzle-management:solver-space'))
  );
  await w.s.apply(openGamePuzzles, 'alice', CHESS_GAME_ID);
  expect(await w.s.read(readPuzzleState, 'alice')).toBe('solving');
});

Then('a solver can still play from the earlier puzzle pool', async (w) => {
  await w.s.apply(
    reopenSpaceLink,
    'alice',
    String(w.memo.get('puzzle-management:solver-space'))
  );
  await w.s.apply(openGamePuzzles, 'alice', CHESS_GAME_ID);
  expect(await w.s.read(readPuzzleState, 'alice')).toBe('solving');
});

Given('another environment has its own puzzle pool', async (w) => {
  await w.s.apply(prepareOtherPuzzleEnvironment);
});
Then("the other environment's puzzle pool is still unchanged", async (w) => {
  expect(await w.s.read(otherPuzzleEnvironmentUnchanged)).toBe(true);
});
