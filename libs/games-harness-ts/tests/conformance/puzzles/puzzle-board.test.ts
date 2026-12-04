import { afterEach, expect, test } from 'bun:test';
import type { TurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import type { SolidDomDriver } from '@pkgs/ui-testing-solid-dom-client-ts/solid-dom-driver';
import { forEveryTurnGame } from '../game-suite';
import type { MountedBoardProps } from './puzzle-board-mount';
import {
  PUZZLE_BOARD as BOARD,
  puzzleBoardDriver,
  UNMARKED,
} from './puzzle-board-mount';
import { puzzleCase } from './puzzle-room';

function boardMounts() {
  let mounted: SolidDomDriver | null = null;

  async function close(): Promise<void> {
    await mounted?.close();
    mounted = null;
  }

  async function mount(
    game: TurnHarnessGame,
    props: MountedBoardProps,
    played: string[] = []
  ): Promise<SolidDomDriver> {
    await close();
    mounted = puzzleBoardDriver(game, props, played);
    await mounted.launch();
    return mounted;
  }

  async function drawn(
    game: TurnHarnessGame,
    props: MountedBoardProps
  ): Promise<string> {
    return (await (await mount(game, props)).snapshotHtml()) ?? '';
  }

  return { close, mount, drawn };
}

type BoardMounts = ReturnType<typeof boardMounts>;

function playsEverySolutionMove(
  game: TurnHarnessGame,
  boards: BoardMounts
): void {
  const c = puzzleCase(game);
  const { layout } = c;
  // regression: chess-automation-keys-before-deferred-board
  test('the automated participant plays each solution move on the puzzle board', async () => {
    for (const fixture of c.known) {
      const trail = c.trail(fixture);
      for (const [index, action] of fixture.solution.entries()) {
        const played: string[] = [];
        const driver = await boards.mount(
          game,
          { position: trail[layout.start + layout.solverStep * index] ?? '' },
          played
        );
        await game.shared.automation.turns.perform(driver, BOARD, action);
        expect({ id: fixture.record.id, played }).toEqual({
          id: fixture.record.id,
          played: [action],
        });
      }
    }
  });
}

function showsMarksAgainstPlainBoard(
  game: TurnHarnessGame,
  boards: BoardMounts
): void {
  const c = puzzleCase(game);
  const { layout } = c;
  test('the board shows a wrong move, a hint and the shown solution', async () => {
    const fixture = c.long;
    const position = c.trail(fixture)[layout.start] ?? '';
    const solution = c.puzzles.marks(position, fixture.solution[0] ?? '');
    if (solution === null) throw new Error('the solution move names no cells');
    const plain = await boards.drawn(game, { position });
    for (const marks of [
      { ...UNMARKED, wrong: solution.to },
      { ...UNMARKED, hint: solution.from ?? solution.to },
      { ...UNMARKED, solution },
    ])
      expect({
        marks,
        same: (await boards.drawn(game, { position, marks })) === plain,
      }).toEqual({
        marks,
        same: false,
      });
  });
}

function reviewBoardTakesNoMove(
  game: TurnHarnessGame,
  boards: BoardMounts
): void {
  const c = puzzleCase(game);
  const { layout } = c;
  test('a review board takes no move', async () => {
    const fixture = c.long;
    const played: string[] = [];
    const driver = await boards.mount(
      game,
      {
        position: c.trail(fixture)[layout.start] ?? '',
        mode: 'review',
        interactive: false,
      },
      played
    );
    await game.shared.automation.turns
      .perform(driver, BOARD, fixture.solution[0] ?? '')
      .catch(() => undefined);
    expect(played).toEqual([]);
  });
}

function everyNotationHasWords(game: TurnHarnessGame): void {
  const c = puzzleCase(game);
  test('every move of a known line has words in each of its notations', () => {
    const notation = game.client.puzzles?.notation;
    for (const fixture of c.known)
      for (const label of fixture.labels) {
        expect(label.trim()).not.toBe('');
        for (const choice of notation?.choices ?? [])
          expect(notation?.format(label, choice).trim()).not.toBe('');
      }
  });
}

forEveryTurnGame(import.meta.path, (game) => {
  const boards = boardMounts();
  afterEach(boards.close);
  playsEverySolutionMove(game, boards);
  showsMarksAgainstPlainBoard(game, boards);
  reviewBoardTakesNoMove(game, boards);
  everyNotationHasWords(game);
});
