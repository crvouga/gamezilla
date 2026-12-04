import { expect } from 'bun:test';
import { addPuzzlesOfGame } from '@libs/game-session-harness-ts/puzzle-file-game';
import {
  choosePuzzleFileGame,
  gamesWithoutPuzzleFile,
  lookForPuzzleFileGames,
  moveToEnvironmentWithoutPuzzleFiles,
  readPuzzleFileGames,
} from '@libs/game-session-harness-ts/puzzle-file-games';
import { Given, Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { recall, remember } from '@libs/harness-ts/spec-world';
import { memoStrings } from './memo-values';
import { puzzleGameId, required } from './puzzle-world';

const OTHER_GAMES = 'puzzle-file-games:without';

Given('the game offers a puzzle file', (w) =>
  w.s.apply(addPuzzlesOfGame, puzzleGameId(w))
);
Given('another game offers no puzzle file', async (w) => {
  const others = await w.s.read(gamesWithoutPuzzleFile);
  expect(others.length).toBeGreaterThan(0);
  remember(w, OTHER_GAMES, others);
});
Given('no game offers a puzzle file', (w) =>
  w.s.apply(moveToEnvironmentWithoutPuzzleFiles)
);
When('{actor} looks for a game to add puzzles to', (w, actor: Actor) =>
  w.s.apply(lookForPuzzleFileGames, actor)
);
When('{actor} chooses the game to add puzzles to', (w, actor: Actor) =>
  w.s.apply(choosePuzzleFileGame, actor, puzzleGameId(w))
);
Then(
  '{actor} is offered the game to add puzzles to',
  async (w, actor: Actor) => {
    expect((await w.s.read(readPuzzleFileGames, actor)).offered).toContain(
      puzzleGameId(w)
    );
  }
);
Then(
  '{actor} is not offered another game to add puzzles to',
  async (w, actor: Actor) => {
    const { offered } = await w.s.read(readPuzzleFileGames, actor);
    const others = required(
      memoStrings(recall(w, OTHER_GAMES)),
      'the other games'
    );
    expect(offered.filter((id) => others.includes(id))).toEqual([]);
  }
);
Then(
  '{actor} is not offered any game to add puzzles to',
  async (w, actor: Actor) => {
    expect((await w.s.read(readPuzzleFileGames, actor)).offered).toEqual([]);
  }
);
