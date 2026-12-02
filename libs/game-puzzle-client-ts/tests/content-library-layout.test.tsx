import { afterEach, beforeEach, expect, test } from 'bun:test';
import {
  PuzzlePacksHomeScreenView,
  type PuzzlePacksHomeScreenViewProps,
} from '@libs/game-puzzle-client-ts/puzzle-packs-home-screen-view';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { KeyRoundIcon } from '@pkgs/ui-root-client-ts/icons';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';

const observers: {
  callback: (entries: { isIntersecting: boolean }[]) => void;
}[] = [];

class RecordingObserver {
  constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
    observers.push({ callback });
  }
  observe(): void {}
  disconnect(): void {}
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    configurable: true,
    value: RecordingObserver,
  });
});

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
  syncing: false,
  onOpenEdition: none,
  onPlay: none,
  onOpenDraft: none,
  onOpenAttempt: none,
  onMoreOwned: none,
  onMoreAttempts: none,
  onMorePublished: none,
};

type Screen = PuzzlePacksHomeScreenViewProps['place']['screen'];

function renderPlace(
  place: Screen,
  view: Partial<PuzzlePacksHomeScreenViewProps> = {}
): void {
  renderLibrary({ ...VIEW, ...view, place: { screen: place } });
}

function buttonNamed(testid: string): HTMLButtonElement {
  const element = screen.getByTestId(testid);
  if (!(element instanceof HTMLButtonElement))
    throw new Error(`${testid} is not a button`);
  return element;
}

const PLACES = ['packs', 'creations', 'playtests', 'history'] as const;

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

// regression: content-library-one-long-page
// regression: content-library-scrolled-past-title
// regression: library-sections-hang-left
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
  fireEvent.click(present(notice.querySelector('button'), 'the retry button'));
  expect(retried).toEqual(['again']);
});

// regression: library-continue-holds-finished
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

// regression: content-library-scrolled-past-title
// regression: library-engineer-copy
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

// regression: library-continue-sparse-desktop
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

test('each list ends in a spinner that loads its own next page', () => {
  const asked: string[] = [];
  const paged = {
    more: { owned: true, attempts: true, published: true },
    onMoreOwned: () => asked.push('owned'),
    onMoreAttempts: () => asked.push('attempts'),
    onMorePublished: () => asked.push('published'),
  };
  const labels: Record<(typeof PLACES)[number], string> = {
    packs: 'Loading more puzzles and packs',
    creations: 'Loading more of your drafts and publications',
    playtests: 'Loading earlier attempts',
    history: 'Loading earlier attempts',
  };
  for (const place of PLACES) {
    renderPlace(place, paged);
    const spinners = screen.getAllByRole('status');
    expect(
      spinners.map((spinner) => spinner.getAttribute('aria-label'))
    ).toEqual([labels[place]]);
    expect(
      screen
        .queryAllByRole('button')
        .filter((button) => /^Load /.test(button.textContent ?? ''))
    ).toEqual([]);
    for (const observer of observers)
      observer.callback([{ isIntersecting: true }]);
    observers.length = 0;
    cleanup();
  }
  expect(asked).toEqual(['published', 'owned', 'attempts', 'attempts']);
});

test('a list at its last page has no spinner under it', () => {
  for (const place of PLACES) {
    renderPlace(place, { syncing: false });
    expect(screen.queryAllByRole('status')).toEqual([]);
    cleanup();
  }
});

// regression: pack-list-empty-art-while-loading-more
test('the empty art never shows under a list that has rows or is still loading', () => {
  const art = 'No published puzzles yet';
  renderPlace('packs', { published: [], syncing: true });
  expect(screen.queryByText(art)).toBeNull();
  expect(screen.getByRole('status')).toBeTruthy();
  cleanup();
  renderPlace('packs', {
    published: [],
    more: { owned: false, attempts: false, published: true },
  });
  expect(screen.queryByText(art)).toBeNull();
  cleanup();
  renderPlace('packs', { published: [], syncing: false });
  expect(screen.queryByTestId('content-bundled-bundled-1')).not.toBeNull();
  expect(screen.queryByText(art)).toBeNull();
  expect(document.querySelector('[data-component="EmptyState"]')).toBeNull();
  cleanup();
  renderPlace('packs', { published: [], bundledPacks: [] });
  expect(screen.queryByText(art)).not.toBeNull();
});

test('every list still loading shows a spinner, not its empty state', () => {
  const empty = {
    bundledPacks: [],
    drafts: [],
    attempts: [],
    playtests: [],
    published: [],
    syncing: true,
  };
  const states = [
    'No published puzzles yet',
    'Nothing built yet',
    'No playtests yet',
    'Nothing played yet',
  ];
  for (const place of PLACES) {
    renderPlace(place, empty);
    for (const text of states)
      expect(document.body.textContent).not.toContain(text);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    cleanup();
  }
});

// regression: library-creation-before-continue
// regression: content-library-create-off-screen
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
  const disabled = (testid: string) => buttonNamed(testid).disabled;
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
    fireEvent.click(
      present(notice.querySelector('button'), 'the retry button')
    );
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

// regression: content-library-mixed-values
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

// regression: library-pack-progress-unlabelled
// regression: library-solved-progress-contradicts
// regression: content-library-sparse-rows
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

// regression: library-difficulty-one-blue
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

test('a starter pack is a plain row: its name and how many are solved', () => {
  renderPlace('packs', {});
  const row = screen.getByTestId('content-bundled-bundled-1');
  expect(row.querySelector('[data-testid="content-thumbnail"]')).toBe(null);
  expect(row.querySelector('[data-testid="content-chip-kind"]')).toBe(null);
  expect(row.querySelector('[data-testid="content-chip-difficulty"]')).toBe(
    null
  );
  expect(row.textContent).toContain('Starter pack');
  expect(row.textContent).toContain('2/5');
  expect(screen.queryByText('Choose a pack, then a puzzle.')).toBeNull();
});
