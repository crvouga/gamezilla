import { expect, mock, test } from 'bun:test';
import {
  GameHomeScreenView,
  type GameMenuChoiceView,
} from '@libs/game-menu-client-ts/game-home-screen-view';
import type { GameMenuPlace } from '@libs/game-menu-client-ts/game-menu-places';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { PuzzleArt } from '@pkgs/ui-root-client-ts/illustration';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';

const PROMPT = 'Drop your disc in the middle column.';
const step = {
  id: 'drop-a-disc',
  objective: () => 'Claim the middle column.',
  title: () => 'Drop a disc',
  prompt: () => PROMPT,
  success: () => 'Centre claimed',
  initial: () => '',
  play: () => '4',
  Board: () => null,
};
const LESSON = [
  step,
  { ...step, id: 'line-up-discs', title: () => 'Connect four' },
] as const;
const TAGLINE = 'Drop discs and line up four';

const PLAY_CHOICES: readonly GameMenuChoiceView[] = [
  {
    screen: 'vs-human',
    title: 'Play with friends',
    caption: 'Play the people in this space',
  },
  {
    screen: 'history',
    title: 'History and stats',
    caption: 'Review your games, wins and draws',
  },
];

const FIND_AN_OPPONENT: GameMenuChoiceView = {
  screen: 'multiplayer',
  title: 'Find opponents',
  caption: 'Meet another Connect Four player',
};

function menu(options: {
  width: number;
  lesson: typeof LESSON | undefined;
  place: GameMenuPlace;
  onOpen?: (place: GameMenuPlace) => void;
  onChoose?: (screen: string) => void;
  choices?: readonly GameMenuChoiceView[];
}) {
  const { clock, timers } = createHarnessClock();
  return renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider fixedLayout={{ width: options.width, height: 900 }}>
        <GameHomeScreenView
          gameId="test-game"
          title="Connect Four"
          tile="discs"
          subtitle={TAGLINE}
          lesson={options.lesson}
          choices={options.choices ?? PLAY_CHOICES}
          onChoose={options.onChoose ?? (() => undefined)}
          place={options.place}
          onOpen={options.onOpen ?? (() => undefined)}
        />
      </ThemeProvider>
    </ClockProvider>
  ));
}

// regression: game-menu-tagline-repeats-rules
test.each([390, 1440])(
  'at %ipx the menu omits its subtitle, and how to play is a direct row',
  (width) => {
    const view = menu({
      width,
      lesson: LESSON,
      place: { screen: 'home' },
    });
    expect(view.queryByText(TAGLINE)).toBeNull();
    expect(view.queryByText(PROMPT)).toBeNull();

    expect(view.getByTestId('game-choice-how-to-play')).toBeTruthy();
    view.unmount();
  }
);

test.each([390, 1440])(
  'at %ipx every destination uses the same treatment without priority tags',
  (width) => {
    const view = menu({
      width,
      lesson: LESSON,
      place: { screen: 'home' },
      choices: [FIND_AN_OPPONENT, ...PLAY_CHOICES],
    });
    const choices = view
      .getAllByRole('listitem')
      .map((item) => item.querySelector('button'));
    expect(choices).toHaveLength(4);
    for (const choice of choices) {
      expect(choice?.getAttribute('data-emphasis')).toBeNull();
      expect(choice?.className).toBe(
        view.getByTestId('game-choice-multiplayer').className
      );
    }
    expect(view.queryByText('Recommended')).toBeNull();
    view.unmount();
  }
);

// regression: game-menu-retired-emphasis-caller
// regression: game-menu-puzzle-stats-not-quiet
test('play and puzzle statistics remain peers in the supplied catalog order', () => {
  const puzzle: GameMenuChoiceView = {
    screen: 'puzzle',
    title: 'Solve puzzles',
    caption: 'Solve rated puzzles and climb the ladder',
  };
  const stats: GameMenuChoiceView = {
    screen: 'stats',
    title: 'History and stats',
    caption: 'Puzzle rating trend and game log',
  };
  const destinations = (choices: readonly GameMenuChoiceView[]): string[] => {
    const view = menu({
      width: 390,
      lesson: undefined,
      place: { screen: 'home' },
      choices,
    });
    const buttons = view
      .getAllByRole('listitem')
      .map((item) => item.querySelector('button'));
    const statsChoice = view.getByTestId('game-choice-stats');
    expect(statsChoice.getAttribute('data-emphasis')).toBeNull();
    for (const button of buttons)
      expect(button?.className).toBe(statsChoice.className);
    const keys = buttons.map(
      (button) => button?.getAttribute('data-testid') ?? ''
    );
    view.unmount();
    return keys;
  };
  expect(
    destinations([
      FIND_AN_OPPONENT,
      present(PLAY_CHOICES[0], 'PLAY_CHOICES[0]'),
      puzzle,
      stats,
    ])
  ).toEqual([
    'game-choice-multiplayer',
    'game-choice-vs-human',
    'game-choice-puzzle',
    'game-choice-stats',
  ]);
  expect(
    destinations([present(PLAY_CHOICES[0], 'PLAY_CHOICES[0]'), puzzle, stats])
  ).toEqual([
    'game-choice-vs-human',
    'game-choice-puzzle',
    'game-choice-stats',
  ]);
  expect(destinations([puzzle, stats])).toEqual([
    'game-choice-puzzle',
    'game-choice-stats',
  ]);
});

test('the other ways to play are full-width rows with their captions', () => {
  const view = menu({
    width: 390,
    lesson: LESSON,
    place: { screen: 'home' },
    choices: [FIND_AN_OPPONENT, ...PLAY_CHOICES],
  });
  const custom = view.getByTestId('game-choice-vs-human');
  expect(custom.closest('ul')).not.toBeNull();
  expect(custom.getAttribute('data-emphasis')).toBeNull();
  expect(custom.textContent).toContain('Play with friends');
  view.unmount();
});

test('every offered choice is directly available in catalog order, followed by the lesson', () => {
  const view = menu({
    width: 390,
    lesson: LESSON,
    place: { screen: 'home' },
    choices: [FIND_AN_OPPONENT, ...PLAY_CHOICES],
  });
  expect(view.getAllByRole('listitem').map((item) => item.textContent)).toEqual(
    ['Find opponents', 'Play with friends', 'History and stats', 'How to play']
  );
  view.unmount();
});

test('a supporting choice opens through the same onChoose', () => {
  const onChoose = mock((_screen: string) => undefined);
  const view = menu({
    width: 390,
    lesson: LESSON,
    place: { screen: 'home' },
    onChoose,
  });

  view.getByTestId('game-choice-history').click();
  expect(onChoose).toHaveBeenCalledWith('history');
  view.getByTestId('game-choice-vs-human').click();
  expect(onChoose).toHaveBeenCalledWith('vs-human');
  view.unmount();
});

test('the how to play row opens its place, and the syllabus links to each playable lesson', () => {
  const onOpen = mock((_place: GameMenuPlace) => undefined);
  const hub = menu({
    width: 390,
    lesson: LESSON,
    place: { screen: 'home' },
    onOpen,
  });

  hub.getByTestId('game-choice-how-to-play').click();
  expect(onOpen).toHaveBeenCalledWith({ screen: 'how-to-play' });
  hub.unmount();
  const rules = menu({
    width: 390,
    lesson: LESSON,
    place: { screen: 'how-to-play' },
  });
  expect(rules.queryByText(PROMPT)).toBeNull();
  expect(rules.getByText('Connect four')).toBeTruthy();
  expect(rules.getAllByText('Claim the middle column.')).toHaveLength(2);
  expect(rules.getByText('Drop a disc')).toBeTruthy();
  expect(
    rules.getByRole('progressbar', { name: 'Course progress' })
  ).toBeTruthy();
  expect(rules.queryByTestId('practice-retry')).toBeNull();
  expect(rules.queryByTestId('game-choice-vs-human')).toBeNull();
  rules.unmount();
});

test('a game that says nothing about how to play offers no such row', () => {
  const view = menu({
    width: 390,
    lesson: undefined,
    place: { screen: 'home' },
  });

  expect(view.queryByTestId('game-choice-how-to-play')).toBeNull();
  expect(view.queryByText(TAGLINE)).toBeNull();
  view.unmount();
});

test('the game menu offers its destinations without a mode choice', () => {
  const view = menu({
    width: 390,
    lesson: LESSON,
    place: { screen: 'home' },
  });
  expect(view.queryByTestId('game-modes')).toBeNull();
  view.unmount();
});

// regression: game-menu-puzzles-show-books
test('both puzzle destinations show the puzzle-piece artwork', () => {
  const reference = renderWithI18n(() => <PuzzleArt />);
  const puzzleSource = reference.container
    .querySelector('img')
    ?.getAttribute('src');
  expect(puzzleSource).toBeTruthy();
  reference.unmount();
  const view = menu({
    width: 390,
    lesson: undefined,
    place: { screen: 'home' },
    choices: ['puzzle', 'puzzle-library'].map((screen) => ({
      screen,
      title: 'Solve puzzles',
      caption: undefined,
    })),
  });
  for (const screen of ['puzzle', 'puzzle-library']) {
    expect(
      view
        .getByTestId(`game-choice-${screen}`)
        .querySelector('img')
        ?.getAttribute('src')
    ).toBe(puzzleSource);
  }
  view.unmount();
});
