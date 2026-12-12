import { afterEach, expect, test } from 'bun:test';
import { FRAME_NO_PLAY } from '@libs/game-session-client-ts/game-frame-empty';
import { cleanup, screen } from '@solidjs/testing-library';
import { frameProps, mountFrame, record } from './frame-fixture';

afterEach(cleanup);

const game = {
  goal: 'Reach the hill first.',
  ruleReminder: 'Leave everyone a path to the hill.',
};
const coach = {
  line: { message: 'Try the left path.' },
  canHint: true,
  onHint: () => undefined,
};
const line = () => screen.getByTestId('coach-line').textContent;

test('a new mode can coach without analysis or a move record', () => {
  mountFrame(() => frameProps({ ...game, record: null }), 390, 'vs-bot');
  expect(line()).toContain(game.goal);
});

test('human play and spectators get only the public rule even if hints are available', () => {
  for (const viewerSide of ['white', null] as const) {
    mountFrame(() =>
      frameProps({ ...game, viewerSide, coach, record: record(['A']) })
    );
    expect(line()).toContain(game.ruleReminder);
    expect(line()).not.toContain(coach.line.message);
    cleanup();
  }
});

test('private bot guidance replaces the public reminder', () => {
  mountFrame(() => frameProps({ ...game, coach }), 390, 'vs-bot');
  expect(line()).toContain(coach.line.message);
  expect(screen.getAllByTestId('coach-line')).toHaveLength(1);
});

test('a draw decision takes precedence over a rule reminder', () => {
  mountFrame(() =>
    frameProps({ ...game, play: { ...FRAME_NO_PLAY, canAnswerDraw: true } })
  );
  expect(line()).toContain('Accept the draw');
});

test('a game without guidance can stay quiet', () => {
  mountFrame(() => frameProps({ record: null }));
  expect(screen.queryByTestId('coach-line')).toBeNull();
});

test("a phone leaves a board workspace's room to its board, which guides play itself", () => {
  mountFrame(() =>
    frameProps({ ...game, boardWorkspace: true, record: record(['A']) })
  );
  expect(screen.queryByTestId('coach-line')).toBeNull();
  cleanup();
  mountFrame(
    () => frameProps({ ...game, boardWorkspace: true, record: record(['A']) }),
    1440
  );
  expect(line()).toContain(game.ruleReminder);
});
