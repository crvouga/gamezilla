import { expect, mock, test } from 'bun:test';
import type { Classroom } from '@libs/how-to-play-client-ts/classroom';
import type { GameLesson } from '@libs/how-to-play-client-ts/lesson';
import { ClassroomView } from '@libs/how-to-play-client-ts/tour';
import {
  applyLessonChange,
  type LessonAttempt,
  type LessonChange,
  startLesson,
} from '@libs/spaces-shared-ts/classroom';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { createSignal } from 'solid-js';

function createBoard(props: {
  readonly position: string;
  readonly readOnly: boolean;
  readonly complete: boolean;
  readonly showGuide: boolean;
  readonly onAction: (action: string) => void;
}) {
  return (
    <div
      data-testid="mock-board"
      data-position={props.position}
      data-readonly={String(props.readOnly)}
      data-guide={String(props.showGuide)}
    >
      <button
        type="button"
        data-testid="mock-move-good"
        onClick={() => props.onAction('good')}
      >
        Good move
      </button>
      <button
        type="button"
        data-testid="mock-move-bad"
        onClick={() => props.onAction('bad')}
      >
        Bad move
      </button>
    </div>
  );
}

const LESSON: GameLesson = [
  {
    id: 'guided-opening',
    title: () => 'Guided opening',
    objective: () => 'Play the guided first move.',
    prompt: () => 'Play the good move.',
    mistakePrompt: (action) =>
      action === 'bad' ? 'Try again. Avoid the bad square.' : null,
    success: () => 'Opening mastered!',
    initial: () => 'start',
    play: (_pos, action) => (action === 'good' ? 'done' : null),
    Board: createBoard,
  },
  {
    id: 'skill-check-tactic',
    title: () => 'Skill check tactic',
    objective: () => 'Find the winning move without a guide.',
    challenge: () => 'Find the winning tactic on your own.',
    prompt: () => 'Hint: play the good move.',
    success: () => 'Tactic solved!',
    initial: () => 'start',
    play: (_pos, action) => (action === 'good' ? 'done' : null),
    Board: createBoard,
  },
];

function mountSharedClassroom(options: {
  readonly watching: boolean;
  readonly board: () => LessonAttempt | null;
  readonly onChoose?: (id: string | null) => void;
  readonly onChange?: (change: LessonChange) => void;
  readonly completed?: (id: string) => boolean;
  readonly onFinish?: (id: string) => void;
  readonly saveFailed?: () => boolean;
}) {
  const { clock, timers } = createHarnessClock();
  const room: Classroom = {
    board: options.board,
    watching: () => options.watching,
    choose: options.onChoose ?? (() => undefined),
    change: options.onChange ?? (() => undefined),
    completed: options.completed ?? (() => false),
    finish: options.onFinish ?? (() => undefined),
    saveFailed: options.saveFailed,
  };
  return renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider fixedLayout={{ width: 1280, height: 900 }}>
        <ClassroomView title="Chess" lesson={LESSON} room={room} />
      </ThemeProvider>
    </ClockProvider>
  ));
}

function expectSpectatorSyllabus(
  host: ReturnType<typeof mountSharedClassroom>,
  guest: ReturnType<typeof mountSharedClassroom>
) {
  expect(host.getByTestId('practice-continue')).toBeTruthy();
  expect(host.getByText('0 of 2 lessons complete')).toBeTruthy();

  expect(guest.queryByTestId('practice-continue')).toBeNull();
  expect(guest.getByText('Spectating')).toBeTruthy();
  expect(guest.getByText('Watching the host choose a lesson')).toBeTruthy();
  expect(guest.getByTestId('practice-lesson-1').textContent).not.toContain(
    'Completed'
  );
}

test('spectators see read-only syllabus and mirror the host live across moves, hints, mistakes, and completion', () => {
  const [board, setBoard] = createSignal<LessonAttempt | null>(null);
  const guestChoose = mock((_id: string | null) => undefined);
  const guestChange = mock((_change: LessonChange) => undefined);
  const guestFinish = mock((_id: string) => undefined);
  const hostCompleted = new Set<string>();
  const [completedVersion, setCompletedVersion] = createSignal(0);

  const host = mountSharedClassroom({
    watching: false,
    board,
    onChoose: (id) =>
      setBoard(id === null ? null : startLesson(id, `run-${id}`)),
    onChange: (change) =>
      setBoard((prev) => (prev ? applyLessonChange(prev, change) : null)),
    completed: (id) => {
      completedVersion();
      return hostCompleted.has(id);
    },
    onFinish: (id) => {
      hostCompleted.add(id);
      setCompletedVersion((n) => n + 1);
    },
  });

  const guest = mountSharedClassroom({
    watching: true,
    board,
    onChoose: guestChoose,
    onChange: guestChange,
    completed: () => true,
    onFinish: guestFinish,
  });

  try {
    expectSpectatorSyllabus(host, guest);
    // Host starts Lesson 2 (Skill Check): guest automatically enters Lesson 2 in spectator mode
    host.getByTestId('practice-lesson-2').click();
    expect(host.getByText('Your turn')).toBeTruthy();
    expect(host.getByTestId('practice-hint')).toBeTruthy();
    expect(host.getByTestId('mock-board').getAttribute('data-guide')).toBe(
      'false'
    );

    expect(guest.getByText('Spectating')).toBeTruthy();
    expect(guest.getByText('Host’s turn')).toBeTruthy();
    expect(guest.getByTestId('practice-prompt').textContent).toContain(
      'Find the winning tactic on your own.'
    );
    expect(guest.queryByTestId('practice-hint')).toBeNull();
    expect(guest.queryByTestId('practice-retry')).toBeNull();
    expect(guest.queryByTestId('practice-syllabus')).toBeNull();
    expect(guest.getByTestId('mock-board').getAttribute('data-readonly')).toBe(
      'true'
    );
    expect(guest.getByTestId('mock-board').getAttribute('data-guide')).toBe(
      'false'
    );

    // Guest clicking inside the board does not mutate state or record completion
    guest.getByTestId('mock-move-good').click();
    expect(guestChange).not.toHaveBeenCalled();
    expect(guestFinish).not.toHaveBeenCalled();

    // Host requests a hint -> both host and guest see the revealed hint and guide
    host.getByTestId('practice-hint').click();
    expect(guest.getByTestId('practice-prompt').textContent).toContain(
      'Hint: play the good move.'
    );
    expect(guest.getByTestId('mock-board').getAttribute('data-guide')).toBe(
      'true'
    );

    // Host completes Lesson 2 -> guest sees Lesson complete & success message, no Next button
    host.getByTestId('mock-move-good').click();
    expect(host.getByText('Lesson complete')).toBeTruthy();
    expect(host.getByTestId('practice-next')).toBeTruthy();
    expect(guest.getByText('Lesson complete')).toBeTruthy();
    expect(guest.getByTestId('practice-prompt').textContent).toContain(
      'Tactic solved!'
    );
    expect(guest.queryByTestId('practice-next')).toBeNull();
    expect(guestFinish).not.toHaveBeenCalled();
    expect(hostCompleted.has('skill-check-tactic')).toBe(true);
  } finally {
    host.unmount();
    guest.unmount();
  }
});

test('host receives contextual mistake feedback and can retry saving progress when persistence fails', () => {
  const [board, setBoard] = createSignal<LessonAttempt | null>(
    startLesson('guided-opening', 'run-1')
  );
  const [saveFailed, setSaveFailed] = createSignal(false);
  const finishes: string[] = [];

  const view = mountSharedClassroom({
    watching: false,
    board,
    onChange: (change) =>
      setBoard((prev) => (prev ? applyLessonChange(prev, change) : null)),
    onFinish: (id) => {
      finishes.push(id);
      setSaveFailed(finishes.length === 1);
    },
    saveFailed,
  });

  try {
    // Specific mistakePrompt fires on anticipated wrong move
    view.getByTestId('mock-move-bad').click();
    expect(view.getByTestId('practice-prompt').textContent).toContain(
      'Avoid the bad square.'
    );

    // Completing the move triggers save failure retry button
    view.getByTestId('mock-move-good').click();
    expect(finishes).toEqual(['guided-opening']);
    expect(view.getByTestId('practice-retry-save')).toBeTruthy();

    // Clicking retry re-invokes finish and clears the failure notice
    view.getByTestId('practice-retry-save').click();
    expect(finishes).toEqual(['guided-opening', 'guided-opening']);
    expect(view.queryByTestId('practice-retry-save')).toBeNull();
  } finally {
    view.unmount();
  }
});
