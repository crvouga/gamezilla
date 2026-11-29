/** @jsxImportSource @solidjs/web */
/**
 * The puzzle sections' own lists: Play puzzles (the named packs, then what
 * others published), Build puzzles (creating, then the person's drafts,
 * with their playtests behind it) and History and stats.
 */

import { afterEach, expect, test } from 'bun:test';
import {
  PuzzlePacksHomeScreenView,
  type PuzzlePacksHomeScreenViewProps,
} from '@libs/game-puzzle-client-ts/puzzle-packs-home-screen-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { KeyRoundIcon } from '@pkgs/ui-root-client-ts/icons';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';

afterEach(cleanup);

const none = (): void => undefined;

const PUBLISHED_PUZZLE = {
  id: 'revision-1',
  document_id: 'document-1',
  kind: 'puzzle',
  title: 'Count to seven',
  description: '',
  difficulty: 'Easy',
} as const;

const VIEW: PuzzlePacksHomeScreenViewProps = {
  status: 'ready',
  place: { screen: 'packs' },
  onOpen: none,
  title: 'Counting',
  create: { status: 'idle' },
  canCreatePuzzle: true,
  onCreate: none,
  bundledPacks: [
    {
      id: 'bundled-r1',
      document_id: 'bundled-1',
      kind: 'pack',
      title: 'Starter pack',
      description: '',
      difficulty: '',
      progress: { completed: 2, total: 5 },
    },
  ],
  drafts: [
    {
      id: 'draft-1',
      kind: 'puzzle',
      title: 'Count to eleven',
      status: 'draft',
    },
  ],
  attempts: [
    { id: 'attempt-1', title: 'Count to seven', completed: false },
    { id: 'attempt-2', title: 'Count to nine', completed: true },
  ],
  playtests: [{ id: 'playtest-1', title: 'Count to eleven', completed: false }],
  published: [
    {
      id: 'revision-1',
      document_id: 'document-1',
      kind: 'puzzle',
      title: 'Count to seven',
      description: '',
      difficulty: 'Easy',
    },
  ],
  more: { owned: false, attempts: false, published: false },
  onOpenEdition: none,
  onPlay: none,
  onOpenDraft: none,
  onOpenAttempt: none,
  onMoreOwned: none,
  onMoreAttempts: none,
  onMorePublished: none,
};

type Screen = PuzzlePacksHomeScreenViewProps['place']['screen'];

/** The section on one of its small screens. */
function renderPlace(
  place: Screen,
  view: Partial<PuzzlePacksHomeScreenViewProps> = {}
): void {
  renderLibrary({ ...VIEW, ...view, place: { screen: place } });
}

const PLACES = ['packs', 'creations', 'playtests', 'history'] as const;

/** What only each screen holds. */
const OWN: Record<(typeof PLACES)[number], readonly string[]> = {
  packs: ['content-bundled-bundled-1', 'content-published-revision-1'],
  creations: [
    'content-create-puzzle',
    'content-create-pack',
    'content-draft-draft-1',
    'content-library-tab-playtests',
  ],
  playtests: ['content-attempt-playtest-1'],
  history: ['content-attempt-attempt-1', 'content-attempt-attempt-2'],
};

// regression: content-library-one-long-page — playing, finished attempts,
// publishing, drafts and playtests competed on one long page, then on a
// hub of rows leading to lists. Playing, building and looking back are now
// separate choices of the game, and no screen holds another's lists.
// regression: content-library-scrolled-past-title — every list stacked in
// one column, so opening the last published puzzle scrolled the title out
// of view. Each section is a screen of its own.
// regression: library-sections-hang-left — wide, "Finished" and the
// playtests hung in one column under a two-column list. Playtests stand on
// their own screen, apart from what was played.
test('playing, building and looking back never share a screen', () => {
  for (const place of PLACES) {
    renderPlace(place);
    for (const testid of OWN[place])
      expect(screen.queryByTestId(testid)).not.toBeNull();
    for (const other of PLACES.filter((entry) => entry !== place))
      for (const testid of OWN[other])
        expect(screen.queryByTestId(testid)).toBeNull();
    expect(document.querySelector('[role="tab"]')).toBeNull();
    expect(
      document
        .querySelector('[data-component="EmbeddedScreen"]')
        ?.getAttribute('data-screen')
    ).toBe(`puzzle-packs-home-${place}`);
    cleanup();
  }
});

// regression: content-play-too-many-presses — a starter pack's puzzle took
// a choice, a hub row, a pack, a puzzle page and a start button. Play
// puzzles lists the packs themselves: a pack opens its grid, and a puzzle
// on its own goes straight to its board.
test('Play lists the named packs first, each with how far along it is', () => {
  const editions: string[] = [];
  const played: string[] = [];
  renderPlace('packs', {
    more: { owned: false, attempts: false, published: true },
    published: [
      PUBLISHED_PUZZLE,
      { ...PUBLISHED_PUZZLE, id: 'revision-2', kind: 'pack', difficulty: '' },
    ],
    onOpenEdition: (id) => editions.push(id),
    onPlay: (id) => played.push(id),
  });
  const rows = [...document.querySelectorAll('[data-component="MenuRow"]')].map(
    (row) => row.getAttribute('data-testid')
  );
  expect(rows).toEqual([
    'content-bundled-bundled-1',
    'content-published-revision-1',
    'content-published-revision-2',
  ]);
  // A pack's progress is solved over total at the row's end, as in a level
  // list, so packs compare at a glance.
  expect(
    screen
      .getByTestId('content-bundled-bundled-1')
      .querySelector('[data-testid="content-pack-solved"]')?.textContent
  ).toBe('2/5 solved');
  fireEvent.click(screen.getByTestId('content-bundled-bundled-1'));
  fireEvent.click(screen.getByTestId('content-published-revision-2'));
  fireEvent.click(screen.getByTestId('content-published-revision-1'));
  expect(editions).toEqual(['bundled-r1', 'revision-2']);
  expect(played).toEqual(['revision-1']);
  expect(screen.queryByTestId('content-create-puzzle')).toBeNull();
});

test('a puzzle that could not be started is said first, with its retry', () => {
  const retried: string[] = [];
  renderPlace('packs', {
    playFailure: 'No room left.',
    onRetryPlay: () => retried.push('again'),
  });
  const notice = screen.getByTestId('content-play-failed');
  expect(notice.textContent).toContain('The puzzle was not started');
  expect(notice.textContent).toContain('No room left.');
  fireEvent.click(notice.querySelector('button') as HTMLElement);
  expect(retried).toEqual(['again']);
});

// regression: library-continue-holds-finished — "Continue" listed finished
// puzzles and private playtests beside the ones to pick up. History holds
// what is unfinished and what is solved under their own titles; the
// playtests of the person's drafts stay with building.
test('History keeps unfinished and solved apart; playtests are their own list', () => {
  const section = (row: HTMLElement) =>
    row.closest('[data-component="PreviewCardGrid"]');
  renderPlace('history');
  const unfinished = screen.getByTestId('content-attempt-attempt-1');
  expect(section(unfinished)?.textContent).toContain('Continue playing');
  expect(section(unfinished)?.textContent).toContain(
    'Each puzzle keeps your place, even if its author changes it later.'
  );
  const finished = screen.getByTestId('content-attempt-attempt-2');
  expect(section(finished)?.textContent?.startsWith('Solved')).toBe(true);
  expect(section(unfinished)).not.toBe(section(finished));
  expect(screen.queryByTestId('content-attempt-playtest-1')).toBeNull();
  expect(screen.getByTestId('content-history-solved').textContent).toContain(
    '1'
  );
  expect(
    screen.getByTestId('content-history-unfinished').textContent
  ).toContain('1');
  cleanup();
  renderPlace('playtests');
  const playtest = screen.getByTestId('content-attempt-playtest-1');
  expect(section(playtest)?.textContent).toContain('Playtests of your drafts');
  expect(section(playtest)?.textContent).toContain(
    "Practice runs don't count toward your progress."
  );
});

// regression: content-library-scrolled-past-title — each saved attempt
// repeated "Your progress is kept at this edition."
// regression: library-engineer-copy — the note said "Each attempt keeps
// your progress at the edition you started" and "Playtests change no
// personal or pack progress". It is said plainly, once for its list.
test('the history note is plain and said once for the list', () => {
  renderPlace('history', {
    attempts: [
      { id: 'attempt-1', title: 'Count to seven', completed: false },
      { id: 'attempt-3', title: 'Count to eight', completed: false },
      { id: 'attempt-4', title: 'Count to ten', completed: false },
    ],
  });
  expect(
    screen.getAllByText(
      'Each puzzle keeps your place, even if its author changes it later.'
    )
  ).toHaveLength(1);
  const text = document.body.textContent ?? '';
  expect(text).not.toContain('Your progress is kept at this edition.');
  expect(text).not.toContain('Each attempt keeps your progress');
  expect(text).not.toMatch(/\bedition\b/i);
  cleanup();
  renderPlace('playtests', {
    playtests: [
      { id: 'playtest-1', title: 'Count to eleven', completed: false },
      { id: 'playtest-2', title: 'Count to twelve', completed: false },
    ],
  });
  expect(
    screen.getAllByText("Practice runs don't count toward your progress.")
  ).toHaveLength(1);
  expect(document.body.textContent).not.toContain('Playtests change no');
});

// regression: library-continue-sparse-desktop — wide, two unfinished
// puzzles were two cards and then an empty page, later padded with
// Browse's picks under "More to play". What is unfinished is one list in
// History that never borrows from what others published.
test('two unfinished puzzles are their list alone, never padded with picks', () => {
  renderWide('history', {
    attempts: [
      { id: 'attempt-1', title: 'Count to seven', completed: false },
      { id: 'attempt-3', title: 'Count to eight', completed: false },
    ],
  });
  expect(screen.queryByTestId('content-library-more-to-play')).toBeNull();
  expect(screen.queryByText('More to play')).toBeNull();
  expect(screen.queryByTestId('content-published-revision-1')).toBeNull();
  expect(screen.queryByTestId('content-bundled-bundled-1')).toBeNull();
});

test('every list says when it is empty', () => {
  const empty = {
    bundledPacks: [],
    drafts: [],
    attempts: [],
    playtests: [],
    published: [],
  };
  const states: Record<(typeof PLACES)[number], string> = {
    packs: 'No published puzzles yet',
    creations: 'Nothing built yet',
    playtests: 'No playtests yet',
    history: 'Nothing played yet',
  };
  for (const place of PLACES) {
    renderPlace(place, empty);
    expect(document.body.textContent).toContain(states[place]);
    expect(
      document.querySelector('[data-component="PreviewCardGrid"]')
    ).toBeNull();
    cleanup();
  }
});

test('each list loads its own next page', () => {
  const asked: string[] = [];
  const paged = {
    more: { owned: true, attempts: true, published: true },
    onMoreOwned: () => asked.push('owned'),
    onMoreAttempts: () => asked.push('attempts'),
    onMorePublished: () => asked.push('published'),
  };
  const labels: Record<(typeof PLACES)[number], string> = {
    packs: 'Load more published puzzles and packs',
    creations: 'Load more of your drafts and publications',
    playtests: 'Load earlier attempts',
    history: 'Load earlier attempts',
  };
  for (const place of PLACES) {
    renderPlace(place, paged);
    const buttons = screen
      .getAllByRole('button')
      .filter((button) => /^Load /.test(button.textContent ?? ''));
    expect(buttons.map((button) => button.textContent)).toEqual([
      labels[place],
    ]);
    fireEvent.click(buttons[0] as HTMLElement);
    cleanup();
  }
  expect(asked).toEqual(['published', 'owned', 'attempts', 'attempts']);
});

// regression: library-creation-before-continue — creating once came before
// the list to continue. Creating now lives only in Build puzzles, first,
// beside what the person has built.
// regression: content-library-create-off-screen — on a phone the create
// controls sat after every list, far below the first screen. They lead
// Build, before the drafts.
test('Build leads with creating, then the drafts, then the playtests', () => {
  const opened: Screen[] = [];
  const created: string[] = [];
  renderPlace('creations', {
    onOpen: (place) => opened.push(place.screen),
    onCreate: (kind) => created.push(kind),
  });
  const rows = [...document.querySelectorAll('[data-component="MenuRow"]')].map(
    (row) => row.getAttribute('data-testid')
  );
  expect(rows).toEqual([
    'content-create-puzzle',
    'content-create-pack',
    'content-library-tab-playtests',
  ]);
  fireEvent.click(screen.getByTestId('content-create-puzzle'));
  fireEvent.click(screen.getByTestId('content-create-pack'));
  fireEvent.click(screen.getByTestId('content-library-tab-playtests'));
  expect(created).toEqual(['puzzle', 'pack']);
  expect(opened).toEqual(['playtests']);
  const draft = screen.getByTestId('content-draft-draft-1');
  for (const create of ['content-create-puzzle', 'content-create-pack'])
    expect(
      screen.getByTestId(create).compareDocumentPosition(draft) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
});

test('creating is one named state: a spinner on its row, the others waiting', () => {
  renderPlace('creations', { create: { status: 'creating', kind: 'pack' } });
  const disabled = (testid: string) =>
    (screen.getByTestId(testid) as HTMLButtonElement).disabled;
  expect(
    screen
      .getByTestId('content-create-pack')
      .querySelector('[data-component="Spinner"]')
  ).not.toBeNull();
  expect(
    screen
      .getByTestId('content-create-puzzle')
      .querySelector('[data-component="Spinner"]')
  ).toBeNull();
  for (const row of [
    'content-library-tab-playtests',
    'content-create-puzzle',
    'content-create-pack',
  ])
    expect(disabled(row)).toBe(true);
});

test('a draft that could not be created is said on every screen, with its retry', () => {
  for (const place of PLACES) {
    const retried: string[] = [];
    renderPlace(place, {
      create: { status: 'failed', kind: 'pack', message: 'No room left.' },
      onCreate: (kind) => retried.push(kind),
    });
    const notice = screen.getByTestId('content-create-failed');
    expect(notice.textContent).toContain('Your draft was not created');
    expect(notice.textContent).toContain('No room left.');
    fireEvent.click(notice.querySelector('button') as HTMLElement);
    expect(retried).toEqual(['pack']);
    cleanup();
  }
});

test('someone who may not create is told so instead of the create rows', () => {
  renderPlace('creations', {
    createDenial: {
      icon: KeyRoundIcon,
      title: 'Sign in to create puzzles',
      dataSet: { testid: 'permission-denial', reason: 'requires_account' },
    },
  });
  expect(screen.queryByTestId('content-create-puzzle')).toBeNull();
  expect(screen.queryByTestId('content-create-pack')).toBeNull();
  expect(screen.getByTestId('permission-denial').textContent).toContain(
    'Sign in to create puzzles'
  );
});

function renderLibrary(view: PuzzlePacksHomeScreenViewProps): void {
  renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <PuzzlePacksHomeScreenView {...view} />
    </ThemeProvider>
  ));
}

function chip(row: HTMLElement, testId: string): HTMLElement {
  const found = row.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  if (found === null) throw new Error(`${testId} is missing`);
  return found;
}

// regression: content-library-mixed-values — the library was all text, and
// one right-hand column mixed a difficulty ("Easy") with a kind ("Puzzle",
// "Pack") and a status ("Draft") as if they were one kind of value. Each
// row now leads with a picture of its board, and kind, difficulty and
// status are chips of three distinct looks.
test('rows lead with their board and keep kind, difficulty and status apart', () => {
  const view: Partial<PuzzlePacksHomeScreenViewProps> = {
    published: [
      { ...PUBLISHED_PUZZLE, preview: 'board-7' },
      {
        ...PUBLISHED_PUZZLE,
        id: 'revision-2',
        kind: 'pack',
        title: 'Weekend counts',
        difficulty: '',
      },
    ],
    renderPreview: (definition) => (
      <span data-testid={`preview-${definition}`}>{definition}</span>
    ),
  };
  renderPlace('packs', view);
  const puzzle = screen.getByTestId('content-published-revision-1');
  const thumbnail = chip(puzzle, 'content-thumbnail');
  expect(thumbnail.querySelector('[data-testid="preview-board-7"]')).not.toBe(
    null
  );
  expect(thumbnail.getAttribute('aria-hidden')).toBe('true');
  expect(chip(puzzle, 'content-chip-kind').textContent).toBe('Puzzle');
  expect(chip(puzzle, 'content-chip-difficulty').textContent).toBe('Easy');
  const pack = screen.getByTestId('content-published-revision-2');
  expect(chip(pack, 'content-thumbnail').getAttribute('data-stacked')).toBe(
    'true'
  );
  expect(chip(pack, 'content-chip-kind').textContent).toBe('Pack');
  expect(pack.querySelector('[data-testid="content-chip-difficulty"]')).toBe(
    null
  );
  const looks = [
    chip(puzzle, 'content-chip-kind'),
    chip(puzzle, 'content-chip-difficulty'),
  ].map((element) => element.getAttribute('data-intent'));
  cleanup();
  renderPlace('creations', view);
  const draft = screen.getByTestId('content-draft-draft-1');
  expect(chip(draft, 'content-chip-status').textContent).toBe('Draft');
  looks.push(chip(draft, 'content-chip-status').getAttribute('data-intent'));
  expect(new Set(looks).size).toBe(3);
});

// regression: library-pack-progress-unlabelled — a finished puzzle's card
// said "Weekend counts · Solved 1/3", which read as the puzzle's own
// progress though it counts the pack's puzzles. The line now says "Pack:
// Weekend counts · 1 of 3 solved".
// regression: library-solved-progress-contradicts — a finished puzzle's
// card read "Finished … 1 of 3 solved", as if it were itself unsolved.
// regression: content-library-sparse-rows — each 960px row held a small
// thumbnail and a title and nothing else, and on a phone "Thirteen
// without …" was cut short. Each card shows the puzzle's difficulty and
// its pack's progress, and its title wraps instead of being cut.
test('attempts say difficulty and pack progress, and titles are never cut short', () => {
  renderPlace('history', {
    attempts: [
      {
        id: 'attempt-1',
        title: 'Thirteen without overshooting, all the way',
        completed: false,
        difficulty: 'Medium',
        pack: { title: 'Weekend counts', completed: 1, total: 3 },
      },
      { id: 'attempt-3', title: 'Count to nine', completed: false },
      {
        id: 'attempt-4',
        title: 'Count to five',
        completed: true,
        pack: { title: 'Weekend counts', completed: 1, total: 3 },
      },
    ],
  });
  const attempt = screen.getByTestId('content-attempt-attempt-1');
  expect(attempt.getAttribute('data-component')).toBe('PreviewCard');
  expect(chip(attempt, 'content-chip-difficulty').textContent).toBe('Medium');
  expect(chip(attempt, 'content-progress').textContent).toBe(
    'Pack: Weekend counts · 1\u00a0of\u00a03\u00a0solved'
  );
  const plain = screen.getByTestId('content-attempt-attempt-3');
  expect(plain.querySelector('[data-testid="content-chip-difficulty"]')).toBe(
    null
  );
  expect(plain.querySelector('[data-testid="content-progress"]')).toBe(null);
  expect(
    chip(screen.getByTestId('content-attempt-attempt-4'), 'content-progress')
      .textContent
  ).toBe('Solved · 1\u00a0of\u00a03 in Weekend counts');
  const title = attempt.querySelector('.textRowTitle');
  expect(title?.textContent).toBe('Thirteen without overshooting, all the way');
  expect(title?.className).not.toMatch(/line-clamp|truncate/);
});

test('attempts are compact rows at every width, drafts are cards', () => {
  for (const place of ['history', 'playtests'] as const) {
    renderWide(place);
    for (const grid of document.querySelectorAll(
      '[data-component="PreviewCardGrid"]'
    ))
      expect(grid.getAttribute('data-layout')).toBe('rows');
    cleanup();
  }
  renderWide('creations');
  expect(
    document
      .querySelector('[data-component="PreviewCardGrid"]')
      ?.getAttribute('data-layout')
  ).toBe('cards');
});

function renderWide(
  place: Screen,
  view: Partial<PuzzlePacksHomeScreenViewProps> = {}
): void {
  renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 1440, height: 900 }}>
      <PuzzlePacksHomeScreenView
        {...VIEW}
        {...view}
        place={{ screen: place }}
      />
    </ThemeProvider>
  ));
}

// regression: library-difficulty-one-blue — "Easy" and "Medium" were the
// same blue tag, so how hard a puzzle is read only from its word. The usual
// words now take tints that climb with them (easy green, medium amber, hard
// red), and any other word an author chose stays the plain info tag.
test('difficulty tags take distinct tints that climb with how hard', () => {
  const difficulties = ['Easy', 'Medium', 'Hard', 'Tricky'];
  renderPlace('packs', {
    published: difficulties.map((difficulty, index) => ({
      ...PUBLISHED_PUZZLE,
      id: `revision-${index}`,
      difficulty,
    })),
  });
  const intents = difficulties.map((_, index) =>
    chip(
      screen.getByTestId(`content-published-revision-${index}`),
      'content-chip-difficulty'
    ).getAttribute('data-intent')
  );
  expect(intents).toEqual(['success', 'warning', 'destructive', 'info']);
});
