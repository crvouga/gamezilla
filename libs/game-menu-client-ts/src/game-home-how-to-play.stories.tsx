import type {
  Classroom,
  ClassroomProgress,
} from '@libs/how-to-play-client-ts/classroom';
import type {
  GameLesson,
  LessonStep,
} from '@libs/how-to-play-client-ts/lesson';
import { ClassroomView } from '@libs/how-to-play-client-ts/tour';
import { type LessonAttempt, startLesson } from '@libs/spaces-shared-ts/games';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  GameHomeScreenView,
  type GameHomeScreenViewProps,
} from './game-home-screen-view';
import { storyGame, storyGameAt } from './game-menu-catalog.example';
import type { GameMenuPlace } from './game-menu-places';

const meta = {
  id: 'screens-game-home-how-to-play',
  title: 'Screens/Space/Game home/How to play',
  component: GameHomeScreenView,
  tags: ['autodocs'],
  parameters: { appRouter: true, catalogLesson: true },
  argTypes: { gameId: { type: 'string', control: 'select' } },
  render: (args, context) => {
    const [place, setPlace] = createSignal<GameMenuPlace>(
      (): GameMenuPlace => ({
        screen: 'lesson',
        id: storyGame(context.loaded, { id: args.gameId }).lesson?.[0].id ?? '',
      })
    );
    return (
      <Show when={storyGame(context.loaded, { id: args.gameId })} keyed>
        {(game) => (
          <GameHomeScreenView
            gameId={game.id}
            title={game.title}
            tile={game.motif}
            subtitle={game.caption}
            lesson={game.lesson}
            cues={game.puzzleContent?.cues ?? game.presentation?.cues}
            choices={[]}
            place={place()}
            onOpen={setPlace}
            onChoose={() => undefined}
          />
        )}
      </Show>
    );
  },
} satisfies Meta<GameHomeScreenViewProps>;
export default meta;
type Story = StoryObj<{ gameId?: string }>;

/** Quoridor's first lesson, open on its board: the coach says what to do. */
export const FirstMove: Story = {};
/** After the first lesson, the second asks for a wall: tapping a gap previews it, a second tap places it. */
export const PlaceAWall: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('practice-board-action-e2')
    );
    await userEvent.click(await canvas.findByTestId('practice-next'));
    const d6 = canvas.getByTestId('practice-board-action-d6');
    const tapGap = () => {
      const lower = d6.getBoundingClientRect();
      const upper = canvas
        .getByTestId('practice-board-action-d7')
        .getBoundingClientRect();
      return userEvent.pointer({
        target: canvas.getByTestId('practice-board'),
        coords: {
          clientX: lower.left + lower.width * 0.75,
          clientY: (upper.bottom + lower.top) / 2,
        },
        keys: '[MouseLeft]',
      });
    };
    await tapGap();
    await expect(d6).toHaveAttribute('data-preview-edge-top', 'true');
    await tapGap();
    await expect(d6).toHaveAttribute('data-edge-top', 'true');
    await expect(
      canvas.getByTestId('practice-board-action-e6')
    ).toHaveAttribute('data-edge-top', 'true');
    await expect(canvas.getByTestId('practice-next')).toBeEnabled();
  },
};

function spectatingLesson(
  loaded: Record<string, unknown>,
  gameId: string | undefined
) {
  if (gameId === undefined) return undefined;
  const game = storyGame(loaded, { id: gameId });
  const lesson = game.lesson;
  const active = lesson?.[0];
  if (lesson === undefined || active === undefined) return undefined;
  return { title: game.title, lesson, activeId: active.id };
}

function spectatorRoom(lessonId: string) {
  const attempt = startLesson(lessonId, 'spectator-demo');
  return {
    board: () => attempt,
    watching: () => true,
    completed: () => false,
    choose: () => undefined,
    change: () => undefined,
    finish: () => undefined,
  };
}

/** A guest watches the host's lesson: no hint, retry or next, only the host's turn. */
export const Spectating: Story = {
  render: (args, context) => {
    const opened = spectatingLesson(context.loaded, args.gameId);
    return (
      <Show when={opened} keyed>
        {(lesson) => (
          <ClassroomView
            title={lesson.title}
            lesson={lesson.lesson}
            room={spectatorRoom(lesson.activeId)}
          />
        )}
      </Show>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('Host’s turn');
    await expect(canvas.getByText('Spectating')).toBeVisible();
    await expect(canvas.queryByTestId('practice-hint')).toBeNull();
    await expect(canvas.queryByTestId('practice-retry')).toBeNull();
    await expect(canvas.queryByTestId('practice-next')).toBeNull();
  },
};

type StoryGame = ReturnType<typeof storyGame>;

function GameHowToPlay(props: {
  readonly game: StoryGame;
  readonly place: GameMenuPlace;
  readonly progress?: ClassroomProgress | undefined;
}): JSX.Element {
  const [place, setPlace] = createSignal<GameMenuPlace>(() => props.place);
  return (
    <GameHomeScreenView
      gameId={props.game.id}
      title={props.game.title}
      tile={props.game.motif}
      subtitle={props.game.caption}
      lesson={props.game.lesson}
      cues={props.game.puzzleContent?.cues ?? props.game.presentation?.cues}
      progress={props.progress}
      choices={[]}
      place={place()}
      onOpen={setPlace}
      onChoose={() => undefined}
    />
  );
}

function storyLesson(game: StoryGame): GameLesson {
  const lesson = game.lesson;
  if (lesson === undefined) throw new Error(`${game.id} has no lesson`);
  return lesson;
}

function chosenGame(
  args: { readonly gameId?: string | undefined },
  loaded: Record<string, unknown>
): StoryGame {
  if (args.gameId === undefined)
    throw new Error('The how to play story requires a gameId');
  return storyGame(loaded, { id: args.gameId });
}

function savedProgress(
  game: StoryGame,
  done: number,
  extra: Partial<ClassroomProgress> = {}
): ClassroomProgress {
  const ids = new Set(
    storyLesson(game)
      .slice(0, done)
      .map((step) => step.id)
  );
  return { completed: (id) => ids.has(id), finish: fn(), ...extra };
}

function syllabus(
  progress?: (game: StoryGame) => ClassroomProgress
): NonNullable<Story['render']> {
  return (args, context) => {
    const game = chosenGame(args, context.loaded);
    return (
      <GameHowToPlay
        game={game}
        place={{ screen: 'how-to-play' }}
        progress={progress?.(game)}
      />
    );
  };
}

/** The classroom before any lesson: every lesson listed and Start course. */
export const Syllabus: Story = {
  render: (args, context) => syllabus()(args, context),
};

/** Part of the way through: completed lessons are marked and Continue course picks up the next. */
export const SyllabusInProgress: Story = {
  render: (args, context) =>
    syllabus((game) => savedProgress(game, 2))(args, context),
};

/** Every lesson done: the course says so and any lesson can be practised again. */
export const SyllabusCourseComplete: Story = {
  render: (args, context) =>
    syllabus((game) => savedProgress(game, storyLesson(game).length))(
      args,
      context
    ),
};

/** Saved progress has not answered yet: the syllabus waits rather than show none done. */
export const SyllabusLoadingProgress: Story = {
  render: (args, context) =>
    syllabus((game) => savedProgress(game, 0, { ready: () => false }))(
      args,
      context
    ),
};

function fixedRoom(options: {
  readonly attempt: LessonAttempt | null;
  readonly watching?: boolean;
  readonly completed?: (id: string) => boolean;
  readonly saveFailed?: boolean;
}): Classroom {
  return {
    board: () => options.attempt,
    watching: () => options.watching ?? false,
    completed: options.completed ?? (() => false),
    choose: fn(),
    change: fn(),
    finish: fn(),
    saveFailed: () => options.saveFailed ?? false,
  };
}

const FINISH_MOVE = 'story-finish';

type ClassroomCase = {
  readonly lesson: GameLesson;
  readonly room: Classroom;
};

function classroom(
  build: (lesson: GameLesson) => ClassroomCase
): NonNullable<Story['render']> {
  return (args, context) => {
    const game = chosenGame(args, context.loaded);
    const shown = build(storyLesson(game));
    return (
      <ClassroomView
        title={game.title}
        lesson={shown.lesson}
        cues={game.puzzleContent?.cues ?? game.presentation?.cues}
        room={shown.room}
      />
    );
  };
}

function attemptOn(
  step: LessonStep,
  change: Partial<LessonAttempt> = {}
): LessonAttempt {
  return { ...startLesson(step.id, `story-${step.id}`), ...change };
}

function finishedOn(
  lesson: GameLesson,
  index: number,
  room: Omit<Parameters<typeof fixedRoom>[0], 'attempt'>
): ClassroomCase {
  const step = lesson.at(index) ?? lesson[0];
  const finishing: LessonStep = {
    ...step,
    play: (position, action) => (action === FINISH_MOVE ? position : null),
    reachedGoal: () => true,
  };
  const shown = lesson.map((each) => (each === step ? finishing : each));
  const [first, second, ...rest] = shown;
  if (first === undefined || second === undefined)
    throw new Error('A lesson has at least two steps');
  return {
    lesson: [first, second, ...rest],
    room: fixedRoom({
      ...room,
      attempt: attemptOn(finishing, { moves: [FINISH_MOVE] }),
    }),
  };
}

function skillCheck(lesson: GameLesson): LessonStep {
  return lesson.find((step) => step.challenge !== undefined) ?? lesson[0];
}

/** A guest in a classroom the host leads: the lessons show, but only the host picks. */
export const SyllabusSpectating: Story = {
  render: (args, context) =>
    classroom((lesson) => ({
      lesson,
      room: fixedRoom({ attempt: null, watching: true }),
    }))(args, context),
};

/** A skill check: the challenge alone, with Show hint for the guided prompt. */
export const SkillCheck: Story = {
  render: (args, context) =>
    classroom((lesson) => ({
      lesson,
      room: fixedRoom({ attempt: attemptOn(skillCheck(lesson)) }),
    }))(args, context),
};

/** The hint is out: the guided prompt and the board's guide replace the bare challenge. */
export const SkillCheckHint: Story = {
  render: (args, context) =>
    classroom((lesson) => ({
      lesson,
      room: fixedRoom({
        attempt: attemptOn(skillCheck(lesson), { hint: true }),
      }),
    }))(args, context),
};

/** A move the lesson refused: the coach says try again and repeats what to do. */
export const WrongMove: Story = {
  render: (args, context) =>
    classroom((lesson) => ({
      lesson,
      room: fixedRoom({
        attempt: attemptOn(lesson[0], { refused: true, retries: 1 }),
      }),
    }))(args, context),
};

/** A shared lesson whose moves no longer replay: the coach says the host can restart it. */
export const PositionLost: Story = {
  render: (args, context) =>
    classroom((lesson) => ({
      lesson,
      room: fixedRoom({
        attempt: attemptOn(lesson[0], { moves: [FINISH_MOVE] }),
        watching: true,
      }),
    }))(args, context),
};

/** The lesson's goal reached: Lesson complete!, with Next lesson, Syllabus and Restart. */
export const LessonComplete: Story = {
  render: (args, context) =>
    classroom((lesson) => finishedOn(lesson, 0, {}))(args, context),
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByTestId('practice-complete-dialog')
    ).toHaveTextContent('Lesson complete!');
  },
};

/** The last lesson finished with every other one done: Course complete! and View syllabus. */
export const CourseComplete: Story = {
  render: (args, context) =>
    classroom((lesson) => finishedOn(lesson, -1, { completed: () => true }))(
      args,
      context
    ),
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByTestId('practice-complete-dialog')
    ).toHaveTextContent('Course complete!');
  },
};

/** The lesson was done but its progress was not saved: a warning and Retry saving progress. */
export const SaveFailed: Story = {
  render: (args, context) =>
    classroom((lesson) => finishedOn(lesson, 0, { saveFailed: true }))(
      args,
      context
    ),
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByText('Progress could not be saved.')
    ).toBeVisible();
  },
};

/** A guest watching the host finish a lesson: waiting for the host to choose the next. */
export const SpectatingLessonComplete: Story = {
  render: (args, context) =>
    classroom((lesson) => finishedOn(lesson, 0, { watching: true }))(
      args,
      context
    ),
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByText('Waiting for the host to choose the next lesson.')
    ).toBeVisible();
  },
};

function catalogFirstLesson(index: number): NonNullable<Story['render']> {
  return (_args, context) => {
    const game = storyGameAt(context.loaded, index);
    return (
      <GameHowToPlay
        game={game}
        place={{ screen: 'lesson', id: storyLesson(game)[0].id }}
      />
    );
  };
}

function lessonParameters(spaceTitle: string) {
  return {
    controls: { exclude: ['gameId'] },
    storyRoute: {
      pathname: '/space/story-room',
      tab: false,
      spaceBody: 'shell',
      spaceTitle,
    },
  };
}

/** The 1st game in the registry: its first lesson's board and coach. */
export const Game1FirstLesson: Story = {
  name: 'Chess first lesson',
  parameters: lessonParameters('Chess'),
  render: (args, context) => catalogFirstLesson(0)(args, context),
};
/** The 2nd game in the registry: its first lesson's board and coach. */
export const Game2FirstLesson: Story = {
  name: 'Connect Four first lesson',
  parameters: lessonParameters('Connect Four'),
  render: (args, context) => catalogFirstLesson(1)(args, context),
};
/** The 3rd game in the registry: its first lesson's board and coach. */
export const Game3FirstLesson: Story = {
  name: 'Battleship first lesson',
  parameters: lessonParameters('Battleship'),
  render: (args, context) => catalogFirstLesson(2)(args, context),
};
/** The 4th game in the registry: its first lesson's board and coach. */
export const Game4FirstLesson: Story = {
  name: 'Numberlink first lesson',
  parameters: lessonParameters('Numberlink'),
  render: (args, context) => catalogFirstLesson(3)(args, context),
};
/** The 5th game in the registry: its first lesson's board and coach. */
export const Game5FirstLesson: Story = {
  name: 'Sokoban first lesson',
  parameters: lessonParameters('Sokoban'),
  render: (args, context) => catalogFirstLesson(4)(args, context),
};
/** The 6th game in the registry: its first lesson's board and coach. */
export const Game6FirstLesson: Story = {
  name: 'Quoridor first lesson',
  parameters: lessonParameters('Quoridor'),
  render: (args, context) => catalogFirstLesson(5)(args, context),
};
/** The 7th game in the registry: its first lesson's board and coach. */
export const Game7FirstLesson: Story = {
  name: 'Quoridor Hill first lesson',
  parameters: lessonParameters('Quoridor Hill'),
  render: (args, context) => catalogFirstLesson(6)(args, context),
};
/** The 8th game in the registry: its first lesson's board and coach. */
export const Game8FirstLesson: Story = {
  name: 'Word Tiles first lesson',
  parameters: lessonParameters('Word Tiles'),
  render: (args, context) => catalogFirstLesson(7)(args, context),
};
/** The 9th game in the registry: its first lesson's board and coach. */
export const Game9FirstLesson: Story = {
  name: 'Word Tiles (3 players) first lesson',
  parameters: lessonParameters('Word Tiles (3 players)'),
  render: (args, context) => catalogFirstLesson(8)(args, context),
};
/** The 10th game in the registry: its first lesson's board and coach. */
export const Game10FirstLesson: Story = {
  name: 'Word Tiles (4 players) first lesson',
  parameters: lessonParameters('Word Tiles (4 players)'),
  render: (args, context) => catalogFirstLesson(9)(args, context),
};
/** The 11th game in the registry: its first lesson's board and coach. */
export const Game11FirstLesson: Story = {
  name: 'Hearts first lesson',
  parameters: lessonParameters('Hearts'),
  render: (args, context) => catalogFirstLesson(10)(args, context),
};
/** The 12th game in the registry: its first lesson's board and coach. */
export const Game12FirstLesson: Story = {
  name: 'Pong first lesson',
  parameters: lessonParameters('Pong'),
  render: (args, context) => catalogFirstLesson(11)(args, context),
};
/** The 13th game in the registry: its first lesson's board and coach. */
export const Game13FirstLesson: Story = {
  name: 'Light Cycles (2 players) first lesson',
  parameters: lessonParameters('Light Cycles (2 players)'),
  render: (args, context) => catalogFirstLesson(12)(args, context),
};
/** The 14th game in the registry: its first lesson's board and coach. */
export const Game14FirstLesson: Story = {
  name: 'Light Cycles (3 players) first lesson',
  parameters: lessonParameters('Light Cycles (3 players)'),
  render: (args, context) => catalogFirstLesson(13)(args, context),
};
/** The 15th game in the registry: its first lesson's board and coach. */
export const Game15FirstLesson: Story = {
  name: 'Light Cycles (4 players) first lesson',
  parameters: lessonParameters('Light Cycles (4 players)'),
  render: (args, context) => catalogFirstLesson(14)(args, context),
};
