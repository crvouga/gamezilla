import { expect, mock, spyOn, test } from 'bun:test';
import type { Classroom } from '@libs/how-to-play-client-ts/classroom';
import type { GameLesson } from '@libs/how-to-play-client-ts/lesson';
import { ClassroomView } from '@libs/how-to-play-client-ts/tour';
import {
  applyLessonChange,
  type LessonAttempt,
  type LessonChange,
  startLesson,
} from '@libs/spaces-shared-ts/games';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { GameCue, GameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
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
    explanation: () => 'Control the centre on your opening turn.',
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
    explanation: () =>
      'Tactics combine threats so your opponent cannot stop both.',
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
  readonly cues?: GameCues;
  readonly onCue?: (cue: GameCue) => void;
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
        <SurfaceStackProvider>
          <ClassroomView
            title="Chess"
            lesson={LESSON}
            room={room}
            cues={options.cues}
            onCue={options.onCue}
          />
        </SurfaceStackProvider>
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

function openSharedLesson() {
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
  return { host, guest, guestChange, guestFinish, hostCompleted };
}

function expectMirroredSkillCheck(
  session: ReturnType<typeof openSharedLesson>
) {
  session.host.getByTestId('practice-lesson-2').click();
  expect(session.host.getByText('Your turn')).toBeTruthy();
  expect(session.host.getByTestId('practice-hint')).toBeTruthy();
  expect(
    session.host.getByTestId('mock-board').getAttribute('data-guide')
  ).toBe('false');
  expect(session.guest.getByText('Spectating')).toBeTruthy();
  expect(session.guest.getByText('Host’s turn')).toBeTruthy();
  expect(session.guest.getByTestId('practice-prompt').textContent).toContain(
    'Find the winning tactic on your own.'
  );
  expect(session.guest.queryByTestId('practice-hint')).toBeNull();
  expect(session.guest.queryByTestId('practice-retry')).toBeNull();
  expect(session.guest.queryByTestId('practice-syllabus')).toBeNull();
  expect(
    session.guest.getByTestId('mock-board').getAttribute('data-readonly')
  ).toBe('true');
  expect(
    session.guest.getByTestId('mock-board').getAttribute('data-guide')
  ).toBe('false');
}

function expectGuestClicksDoNothing(
  session: ReturnType<typeof openSharedLesson>
) {
  session.guest.getByTestId('mock-move-good').click();
  expect(session.guestChange).not.toHaveBeenCalled();
  expect(session.guestFinish).not.toHaveBeenCalled();
}

function expectSharedHint(session: ReturnType<typeof openSharedLesson>) {
  session.host.getByTestId('practice-hint').click();
  expect(session.guest.getByTestId('practice-prompt').textContent).toContain(
    'Hint: play the good move.'
  );
  expect(
    session.guest.getByTestId('mock-board').getAttribute('data-guide')
  ).toBe('true');
}

function expectSharedCompletion(session: ReturnType<typeof openSharedLesson>) {
  session.host.getByTestId('mock-move-good').click();
  expect(session.host.getByText('Lesson complete')).toBeTruthy();
  expect(session.host.getByTestId('practice-next')).toBeTruthy();
  expect(session.guest.getByText('Lesson complete')).toBeTruthy();
  expect(session.guest.getByTestId('practice-prompt').textContent).toContain(
    'Tactic solved!'
  );
  expect(session.guest.queryByTestId('practice-next')).toBeNull();
  expect(session.guestFinish).not.toHaveBeenCalled();
  expect(session.hostCompleted.has('skill-check-tactic')).toBe(true);
}

test('spectators see read-only syllabus and mirror the host live across moves, hints, mistakes, and completion', () => {
  const session = openSharedLesson();
  try {
    expectSpectatorSyllabus(session.host, session.guest);
    expectMirroredSkillCheck(session);
    expectGuestClicksDoNothing(session);
    expectSharedHint(session);
    expectSharedCompletion(session);
  } finally {
    session.host.unmount();
    session.guest.unmount();
  }
});

function retrySaveButton(): HTMLElement | null {
  return document.body.querySelector<HTMLElement>(
    '[data-testid="practice-retry-save"]'
  );
}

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
    view.getByTestId('mock-move-bad').click();
    expect(view.getByTestId('practice-prompt').textContent).toContain(
      'Avoid the bad square.'
    );

    view.getByTestId('mock-move-good').click();
    expect(finishes).toEqual(['guided-opening']);
    expect(retrySaveButton()).toBeTruthy();

    retrySaveButton()?.click();
    expect(finishes).toEqual(['guided-opening', 'guided-opening']);
    expect(retrySaveButton()).toBeNull();
  } finally {
    view.unmount();
  }
});

function captureFocusCalls() {
  const calls: { element: HTMLElement; options: FocusOptions | undefined }[] =
    [];
  const original = HTMLElement.prototype.focus;
  const spy = spyOn(HTMLElement.prototype, 'focus').mockImplementation(
    function (this: HTMLElement, options?: FocusOptions) {
      calls.push({ element: this, options });
      original.call(this, options);
    }
  );
  return { calls, restore: () => spy.mockRestore() };
}

test('completing a lesson focuses the next-lesson button without scrolling the viewport', () => {
  const [board, setBoard] = createSignal<LessonAttempt | null>(
    startLesson('guided-opening', 'run-1')
  );
  const view = mountSharedClassroom({
    watching: false,
    board,
    onChange: (change) =>
      setBoard((prev) => (prev ? applyLessonChange(prev, change) : null)),
  });
  const focusSpy = captureFocusCalls();

  try {
    view.getByTestId('mock-move-good').click();
    const nextButton = view.getByTestId('practice-next');
    expect(document.activeElement).toBe(nextButton);
    const nextFocus = focusSpy.calls.find(
      (call) => call.element === nextButton
    );
    expect(nextFocus?.options).toEqual({ preventScroll: true });
  } finally {
    focusSpy.restore();
    view.unmount();
  }
});

test('lessons show concept explanations, play game cues, and celebrate completion in a dismissible modal', () => {
  const [board, setBoard] = createSignal<LessonAttempt | null>(
    startLesson('skill-check-tactic', 'run-1')
  );
  const completed = new Set<string>(['guided-opening']);
  const playedCues: GameCue[] = [];
  const view = mountSharedClassroom({
    watching: false,
    board,
    completed: (id) => completed.has(id),
    onFinish: (id) => completed.add(id),
    onChange: (change) =>
      setBoard((prev) => (prev ? applyLessonChange(prev, change) : null)),
    cues: ({ before, after }) => (before !== after ? ['move'] : []),
    onCue: (cue) => playedCues.push(cue),
  });

  try {
    expect(view.getByTestId('practice-explanation').textContent).toContain(
      'Tactics combine threats so your opponent cannot stop both.'
    );

    view.getByTestId('mock-move-bad').click();
    expect(playedCues).toContain('puzzle-wrong');

    view.getByTestId('practice-hint').click();
    expect(playedCues).toContain('puzzle-hint');

    view.getByTestId('mock-move-good').click();
    expect(playedCues).toContain('move');
    expect(playedCues).toContain('pack-completed');

    const dialog = view.getByRole('dialog');
    expect(dialog.textContent).toContain('Course complete!');
    expect(dialog.textContent).toContain('Tactic solved!');
    expect(view.getByTestId('practice-complete-dialog')).toBeTruthy();
    expect(view.getByTestId('practice-next')).toBeTruthy();

    view.getByTestId('game-result-close').click();
    expect(view.queryByRole('dialog')).toBeNull();
    expect(view.getByTestId('practice-next')).toBeTruthy();
    expect(view.getByTestId('practice-explanation').textContent).toContain(
      'Tactic solved!'
    );

    view.getByTestId('game-show-result').click();
    expect(view.getByRole('dialog')).toBeTruthy();
  } finally {
    view.unmount();
  }
});
