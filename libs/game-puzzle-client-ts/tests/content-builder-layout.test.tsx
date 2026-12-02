import { afterEach, expect, test } from 'bun:test';
import {
  ContentAuthorScreenView,
  type ContentAuthorScreenViewProps,
} from '@libs/game-puzzle-client-ts/content-author-screen-view';
import type { ContentBuilderStanding } from '@libs/game-puzzle-client-ts/content-builder-standing';
import {
  ContentPackEditorView,
  ContentPackItemRow,
} from '@libs/game-puzzle-client-ts/content-pack-editor-view';
import {
  ContentPublicationControlsView,
  type ContentPublicationControlsViewProps,
} from '@libs/game-puzzle-client-ts/content-publication-controls-view';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

function buttonNamed(testid: string): HTMLButtonElement {
  const element = screen.getByTestId(testid);
  if (!(element instanceof HTMLButtonElement))
    throw new Error(`${testid} is not a button`);
  return element;
}

const DESKTOP = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;

function mount(
  ui: () => JSX.Element,
  size: { width: number; height: number } = DESKTOP
): void {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={size}>{ui()}</ThemeProvider>
    </ClockProvider>
  ));
}

const resolved = async (): Promise<void> => undefined;

function publication(
  overrides: Partial<ContentPublicationControlsViewProps> = {}
): JSX.Element {
  return (
    <ContentPublicationControlsView
      copyState={{ kind: 'draft' }}
      kind="pack"
      validation="unchecked"
      validationMessage=""
      proven={false}
      pending={null}
      published={false}
      disabled={false}
      onValidate={resolved}
      onPublish={resolved}
      onViewPublication={() => undefined}
      onWithdraw={() => undefined}
      {...overrides}
    />
  );
}

function variants(): { validate: string | null; publish: string | null } {
  return {
    validate: screen
      .getByTestId('content-validate')
      .getAttribute('data-variant'),
    publish: screen.getByTestId('content-publish').getAttribute('data-variant'),
  };
}

// regression: content-builder-two-primary-actions
// regression: builder-publish-three-button-weights
test('until the draft passes its check, Validate is the one filled step', () => {
  mount(() => publication());
  expect(variants().validate).toBe('solid');
  expect(variants().publish).not.toBe('solid');
});

test('once the draft passes its check, Publish is the one filled step', () => {
  mount(() => publication({ validation: 'valid' }));
  expect(variants()).toEqual({ validate: 'outline', publish: 'solid' });
});

// regression: builder-publish-looks-ready-early
test('until a playtest proves a puzzle, the playtest is the one filled step', () => {
  const next: boolean[] = [];
  mount(() =>
    publication({
      kind: 'puzzle',
      before: (isNext) => {
        next.push(isNext());
        return <span data-testid="playtest" />;
      },
    })
  );
  expect(next).toEqual([true]);
  expect(variants().validate).not.toBe('solid');
  expect(variants().publish).not.toBe('solid');
});

test('a proven puzzle not yet checked fills Validate, and Publish stays quiet', () => {
  const next: boolean[] = [];
  mount(() =>
    publication({
      kind: 'puzzle',
      proven: true,
      before: (isNext) => {
        next.push(isNext());
        return <span data-testid="playtest" />;
      },
    })
  );
  expect(next).toEqual([false]);
  expect(variants().validate).toBe('solid');
  expect(variants().publish).not.toBe('solid');
});

function row(
  id: string,
  first: boolean,
  last: boolean,
  onOpen: () => void = () => undefined
): JSX.Element {
  return (
    <ContentPackItemRow
      id={id}
      position={first ? 1 : 2}
      title={`Puzzle ${id}`}
      caption=""
      status="published"
      first={first}
      last={last}
      disabled={false}
      open="edit"
      onOpen={onOpen}
      onUp={() => undefined}
      onDown={() => undefined}
      onRemove={() => undefined}
    />
  );
}

// regression: pack-builder-shows-player-progress
test("a pack's puzzles are listed in order, each with its tools and no play controls", () => {
  mount(() => (
    <SurfaceStackProvider>
      <ContentPackEditorView
        readable
        count={2}
        order={
          <>
            {row('a', true, false)}
            {row('b', false, true)}
          </>
        }
        candidates={[]}
        addDisabled={false}
        onAdd={() => undefined}
      />
    </SurfaceStackProvider>
  ));
  const order = screen.getByTestId('content-pack-order');
  expect(
    order.textContent?.startsWith('Puzzles in this pack1Puzzle aPublished')
  ).toBe(true);
  expect(screen.getByTestId('content-pack-position-b').textContent).toBe('2');
  expect(
    before(
      screen.getByTestId('content-pack-item-a'),
      screen.getByTestId('content-pack-item-b')
    )
  ).toBe(true);
  const first = screen.getByTestId('content-pack-item-a');
  expect(
    first.querySelector('[data-component="MenuRowAction"]')?.textContent
  ).toContain('Puzzle a');
  const menu = first.querySelector('[data-testid="content-pack-menu"]');
  if (!(menu instanceof HTMLElement)) throw new Error('no row menu');
  fireEvent.click(menu);
  expect(screen.getByTestId('content-pack-up').hasAttribute('disabled')).toBe(
    true
  );
  expect(screen.queryByText(/puzzles completed/)).toBeNull();
  expect(screen.queryByText(/^Continue /)).toBeNull();
});

// regression: pack-builder-row-tools-squeeze-titles
// regression: pack-row-three-controls
test('a pack row opens on a tap anywhere, its status a chip, the rest in one menu', () => {
  let opened = 0;
  mount(
    () => (
      <SurfaceStackProvider>
        <ContentPackEditorView
          readable
          count={2}
          order={
            <>
              {row('a', true, false)}
              {row('b', false, true, () => {
                opened += 1;
              })}
            </>
          }
          candidates={[]}
          addDisabled={false}
          onAdd={() => undefined}
        />
      </SurfaceStackProvider>
    ),
    PHONE
  );
  const second = screen.getByTestId('content-pack-item-b');
  const buttons = [...second.querySelectorAll('button')];
  expect(buttons.length).toBe(2);
  const [open, menu] = buttons;
  if (open === undefined || menu === undefined) throw new Error('no row');
  expect(open.getAttribute('data-component')).toBe('MenuRowAction');
  expect(open.textContent).toBe('2Puzzle bPublished');
  expect(
    open.querySelector('[data-testid="content-chip-status"]')
  ).not.toBeNull();
  expect(open.contains(menu)).toBe(false);
  expect(menu.getAttribute('data-testid')).toBe('content-pack-menu');
  expect(menu).toBe(
    screen.getByRole('button', { name: 'Move or remove Puzzle b' })
  );
  fireEvent.click(open);
  expect(opened).toBe(1);
  fireEvent.click(menu);
  expect(opened).toBe(1);
  expect(
    screen.getAllByRole('menuitem').map((item) => item.textContent)
  ).toEqual(['Move up', 'Move down', 'Remove from pack']);
  expect(screen.getByTestId('content-pack-down').hasAttribute('disabled')).toBe(
    true
  );
  const order = screen.getByTestId('content-pack-order');
  expect(order.closest('[data-component="ContentPackEditor"]')).not.toBeNull();
  expect(order.parentElement?.className).toContain('canvas');
});

function before(a: Element, b: Element): boolean {
  return (
    (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  );
}

type Place = ContentAuthorScreenViewProps['place'];

const PLACES: readonly Place[] = [
  { screen: 'details' },
  { screen: 'board' },
  { screen: 'preview', puzzleId: null },
  { screen: 'publish' },
  { screen: 'copies' },
];

function builder(
  overrides: Partial<ContentAuthorScreenViewProps> = {}
): JSX.Element {
  return (
    <ContentAuthorScreenView
      status="ready"
      documentId="doc-1"
      draftId="draft-1"
      kind="pack"
      body={{
        title: 'Weekend counts',
        description: 'Three counts that get harder.',
        difficulty: '',
        definition: '',
      }}
      save={{ saving: false, dirty: false, error: null }}
      conflicted={false}
      metadataDisabled={false}
      disabled={false}
      place={{ screen: 'board' }}
      onOpen={() => undefined}
      standing={{ kind: 'validate', invalid: false }}
      puzzles={3}
      copies={2}
      history={<span data-testid="history" />}
      publication={publication()}
      stage={<span data-testid="editor" />}
      preview={<span data-testid="solver-view" />}
      keptCopies={<span data-testid="copies" />}
      onChangeBody={() => undefined}
      onSaveAgain={() => undefined}
      onReturnToLibrary={() => undefined}
      onLeave={() => undefined}
      {...overrides}
    />
  );
}

const OWN: Record<Place['screen'], string> = {
  details: 'content-title',
  board: 'editor',
  preview: 'solver-view',
  publish: 'content-validate',
  copies: 'copies',
};

// regression: pack-builder-steps-out-of-order
test('the builder opens on its board, with its commands in the bar under it', () => {
  const opened: Place[] = [];
  let left = 0;
  mount(() =>
    builder({
      onOpen: (place) => opened.push(place),
      onLeave: () => {
        left += 1;
      },
    })
  );
  const bar = screen.getByRole('group', { name: 'Building commands' });
  expect(before(screen.getByTestId('editor'), bar)).toBe(true);
  const commands = [
    ...bar.querySelectorAll('[data-component="Button"]'),
  ].flatMap((button) => {
    const testid = button.getAttribute('data-testid');
    return testid === null ? [] : [testid];
  });
  expect(commands).toEqual([
    'content-preview',
    'content-open-copies',
    'content-open-publish',
  ]);
  expect(bar.contains(screen.getByTestId('history'))).toBe(true);
  expect(screen.getByTestId('content-author-standing').textContent).toBe(
    'Validate next, then publish'
  );
  expect(screen.getByTestId('content-open-copies').textContent).toBe(
    'Copies (2)'
  );
  for (const command of commands) fireEvent.click(screen.getByTestId(command));
  fireEvent.click(screen.getByTestId('content-author-open-details'));
  expect(opened).toEqual([
    { screen: 'preview', puzzleId: null },
    { screen: 'copies' },
    { screen: 'publish' },
    { screen: 'details' },
  ]);
  fireEvent.click(screen.getByTestId('content-author-leave'));
  expect(left).toBe(1);
  expect(document.querySelector('[data-component="MenuRow"]')).toBeNull();
  for (const place of PLACES.filter((entry) => entry.screen !== 'board'))
    expect(screen.queryByTestId(OWN[place.screen])).toBeNull();
});

test('every step is a screen of its own, holding only its own controls', () => {
  for (const place of PLACES) {
    mount(() => builder({ place }));
    expect(screen.getByTestId(OWN[place.screen])).toBeDefined();
    for (const other of PLACES.filter((entry) => entry.screen !== place.screen))
      expect(screen.queryByTestId(OWN[other.screen])).toBeNull();
    const root = screen.getByTestId('content-author');
    expect(root.getAttribute('data-place')).toBe(place.screen);
    expect(root.getAttribute('data-documentid')).toBe('doc-1');
    expect(root.getAttribute('data-draftid')).toBe('draft-1');
    expect(root.getAttribute('data-screen')).toBe(
      `puzzle-pack-builder-${place.screen}`
    );
    expect(document.querySelector('[aria-expanded]')).toBeNull();
    expect(document.querySelector('[role="tab"]')).toBeNull();
    cleanup();
  }
});

const STANDINGS: readonly [
  ContentBuilderStanding,
  string,
  string | null,
  string | null,
][] = [
  [
    { kind: 'puzzles', waiting: ['Count to nine'] },
    '1 puzzle in the pack is still a draft',
    'content-open-waiting',
    'Finish Count to nine',
  ],
  [{ kind: 'fix' }, 'Fix the board, then playtest', null, null],
  [
    { kind: 'playtest' },
    'Playtest next, then validate',
    'content-open-publish',
    'Playtest',
  ],
  [
    { kind: 'validate', invalid: false },
    'Validate next, then publish',
    'content-open-publish',
    'Validate',
  ],
  [
    { kind: 'validate', invalid: true },
    'Validation found something to fix',
    'content-open-publish',
    'Correct the draft',
  ],
  [{ kind: 'publish' }, 'Ready to publish', 'content-open-publish', 'Publish'],
  [
    { kind: 'published', current: true },
    'Published',
    'content-view-publication',
    'View published',
  ],
  [{ kind: 'reading' }, 'Checking publication', null, null],
  [
    { kind: 'pending', connection: 'online' },
    'Awaiting confirmation',
    null,
    null,
  ],
  [
    { kind: 'pending', connection: 'offline' },
    'Waiting for connection',
    null,
    null,
  ],
  [{ kind: 'published', current: false }, 'Previously published', null, null],
];

test('the bar has at most one filled command: the next step, leading to where it is taken', () => {
  for (const [standing, value, testid, label] of STANDINGS) {
    const opened: Place[] = [];
    let waiting = 0;
    let viewed = 0;
    mount(() =>
      builder({
        standing,
        onOpen: (place) => opened.push(place),
        onOpenWaiting: () => {
          waiting += 1;
        },
        onViewPublication: () => {
          viewed += 1;
        },
      })
    );
    expect(screen.getByTestId('content-author-standing').textContent).toContain(
      value
    );
    const filled = [
      ...document.querySelectorAll(
        '[data-component="Button"][data-variant="solid"]'
      ),
    ];
    if (testid === null) {
      expect(filled).toHaveLength(0);
      cleanup();
      continue;
    }
    expect(filled.map((button) => button.getAttribute('data-testid'))).toEqual([
      testid,
    ]);
    expect(filled[0]?.textContent).toBe(label ?? '');
    fireEvent.click(present(filled[0], 'the filled command'));
    expect(opened).toEqual(
      testid === 'content-open-publish' ? [{ screen: 'publish' }] : []
    );
    expect(waiting).toBe(testid === 'content-open-waiting' ? 1 : 0);
    expect(viewed).toBe(testid === 'content-view-publication' ? 1 : 0);
    cleanup();
  }
});

// regression: builder-editing-tools-apart-from-stage
test('undo and redo are the bar under the board; publishing is a screen of its own', () => {
  mount(() => builder({ kind: 'puzzle', place: { screen: 'board' } }));
  const stage = screen.getByTestId('content-author-stage');
  const bar = screen.getByRole('group', { name: 'Building commands' });
  expect(bar.contains(screen.getByTestId('history'))).toBe(true);
  expect(stage.contains(screen.getByTestId('editor'))).toBe(true);
  expect(before(screen.getByTestId('editor'), bar)).toBe(true);
  expect(bar.previousElementSibling?.contains(stage)).toBe(true);
  expect(screen.getByTestId('content-author-stage-step').textContent).toBe(
    'Board'
  );
  expect(screen.queryByTestId('content-author-publish')).toBeNull();
  cleanup();
  mount(() =>
    builder({
      kind: 'puzzle',
      place: { screen: 'publish' },
      publication: publication({
        kind: 'puzzle',
        before: () => <span data-testid="playtest" />,
      }),
    })
  );
  const publish = screen.getByTestId('content-author-publish');
  expect(publish.contains(screen.getByTestId('playtest'))).toBe(true);
  expect(publish.contains(screen.getByTestId('content-validate'))).toBe(true);
  expect(publish.contains(screen.getByTestId('content-publish'))).toBe(true);
  expect(screen.queryByTestId('editor')).toBeNull();
});

for (const [size, name] of [
  [PHONE, 'a phone'],
  [DESKTOP, 'a desktop'],
] as const)
  test(`on ${name} the board reads header, status, board, then undo and redo`, () => {
    const opened: Place[] = [];
    mount(
      () =>
        builder({
          kind: 'puzzle',
          place: { screen: 'board' },
          onOpen: (place) => opened.push(place),
        }),
      size
    );
    const header = document.querySelector(
      '[data-component="EditorStageHeader"]'
    );
    if (header === null) throw new Error('no header');
    const title = screen.getByTestId('content-author-title');
    expect(header.contains(title)).toBe(true);
    expect(title.textContent).toBe('Weekend counts');
    const save = screen.getByTestId('content-draft-save-status');
    const status = save.closest('[data-component="EditorStageStatus"]');
    if (status === null) throw new Error('no status line');
    expect(status.textContent).toBe(
      'Board · Saved on this device. Changes share when connected.'
    );
    const bar = screen.getByRole('group', { name: 'Building commands' });
    expect(before(header, status)).toBe(true);
    expect(before(status, screen.getByTestId('editor'))).toBe(true);
    expect(before(screen.getByTestId('editor'), bar)).toBe(true);
    fireEvent.click(screen.getByTestId('content-author-open-details'));
    expect(opened).toEqual([{ screen: 'details' }]);
  });

test('a puzzle whose board cannot be played says so in the line above it', () => {
  mount(() =>
    builder({ kind: 'puzzle', place: { screen: 'board' }, playable: false })
  );
  const status = screen
    .getByTestId('content-draft-save-status')
    .closest('[data-component="EditorStageStatus"]');
  expect(status?.textContent).toBe(
    'Board · Saved on this device. Changes share when connected. · Cannot be played yet. Fix the board.'
  );
  cleanup();
  mount(() =>
    builder({ kind: 'pack', place: { screen: 'board' }, playable: false })
  );
  expect(screen.queryByTestId('content-author-board-unplayable')).toBeNull();
});

// regression: builder-publish-bar-covers-content
// regression: builder-publish-strip-clips-stage
for (const [size, name] of [
  [PHONE, 'a phone'],
  [DESKTOP, 'a desktop'],
] as const)
  test(`on ${name} nothing is pinned over the board or the publish screen`, () => {
    mount(() => builder({ place: { screen: 'board' } }), size);
    const board = document.querySelector(
      '[data-screen="puzzle-pack-builder-board"]'
    );
    expect(board?.contains(screen.getByTestId('content-author-stage'))).toBe(
      true
    );
    expect(board?.parentElement?.children.length).toBe(1);
    expect(screen.queryByTestId('content-validate')).toBeNull();
    expect(
      document.querySelector('[data-component="EmbeddedScreenFooter"]')
    ).toBeNull();
    cleanup();
    mount(() => builder({ place: { screen: 'publish' } }), size);
    const scroller = document.querySelector(
      '[data-screen="puzzle-pack-builder-publish"]'
    );
    expect(
      scroller?.contains(screen.getByTestId('content-author-publish'))
    ).toBe(true);
    expect(scroller?.parentElement?.children.length).toBe(1);
    expect(
      document.querySelector('[data-component="EmbeddedScreenFooter"]')
    ).toBeNull();
    expect(document.querySelector('[data-component="StepFooter"]')).toBeNull();
  });

// regression: builder-step-two-left-of-step-one
test('the details are a form of their own; only the board and the preview are stages', () => {
  for (const place of PLACES) {
    mount(() => builder({ place }));
    expect(
      document.querySelector('[data-component="GameLayout"]') !== null
    ).toBe(place.screen === 'preview');
    expect(
      document.querySelector('[data-component="EditorStageScreen"]') !== null
    ).toBe(place.screen === 'board');
    cleanup();
  }
  mount(() => builder({ place: { screen: 'details' } }));
  const details = screen.getByTestId('content-author-details');
  expect(details.closest('[data-component="GameLayout"]')).toBeNull();
  expect(details.contains(screen.getByTestId('content-title'))).toBe(true);
  expect(details.contains(screen.getByTestId('content-description'))).toBe(
    true
  );
  expect(details.contains(screen.getByTestId('content-difficulty'))).toBe(true);
});

// regression: builder-details-before-canvas
test('the details stay behind the header, never in front of the board', () => {
  const opened: Place[] = [];
  mount(() => builder({ onOpen: (place) => opened.push(place) }), PHONE);
  expect(screen.queryByTestId('content-title')).toBeNull();
  fireEvent.click(screen.getByTestId('content-author-open-details'));
  expect(opened).toEqual([{ screen: 'details' }]);
});

test('an untitled draft says so in its header', () => {
  mount(
    () =>
      builder({
        body: { title: '', description: '', difficulty: '', definition: '' },
      }),
    PHONE
  );
  expect(screen.getByTestId('content-author-title').textContent).toBe(
    'Untitled draft'
  );
});

test('the details form changes the draft as it is typed, and Done returns to the steps', () => {
  const bodies: string[] = [];
  const opened: Place[] = [];
  mount(() =>
    builder({
      place: { screen: 'details' },
      onChangeBody: (body) => bodies.push(body.title),
      onOpen: (place) => opened.push(place),
    })
  );
  fireEvent.input(screen.getByLabelText('Title'), {
    target: { value: 'Weekday counts' },
  });
  expect(bodies).toEqual(['Weekday counts']);
  const done = screen.getByTestId('content-details-done');
  expect(done.getAttribute('data-variant')).toBe('outline');
  fireEvent.click(done);
  expect(opened).toEqual([{ screen: 'board' }]);
});

// regression: builder-proof-pill-floats
test('the publish screen says where the draft stands in its own text', () => {
  mount(() =>
    builder({
      kind: 'puzzle',
      place: { screen: 'publish' },
      publication: publication({ kind: 'puzzle' }),
    })
  );
  const status = screen.getByTestId('content-publication-status');
  expect(screen.getByTestId('content-author-publish').contains(status)).toBe(
    true
  );
  expect(status.tagName).toBe('P');
  expect(status.textContent).toBe(
    'Next: finish a playtest to show the puzzle can be solved.'
  );
  expect(
    screen.getByTestId('content-proof').closest('[data-component="Badge"]')
  ).toBeNull();
});

const PLACE_NAMES: Record<Place['screen'], string> = {
  details: 'Details',
  board: 'Puzzles',
  preview: 'Preview',
  publish: 'Check and publish',
  copies: 'Draft copies',
};

// regression: pack-builder-phone-list-buried
test('the shell shows on every place: the title, where it is, and the save line', () => {
  for (const place of PLACES.filter((each) => each.screen !== 'board')) {
    mount(() => builder({ place }), PHONE);
    const save = screen.getByTestId('content-draft-save-status');
    expect(save.getAttribute('role')).toBe('status');
    const intro = save.closest('[data-component="ScreenIntro"]');
    expect(intro?.textContent).toContain(
      `${PLACE_NAMES[place.screen]} · Saved on this device.`
    );
    expect(intro?.contains(screen.getByTestId('content-author-title'))).toBe(
      true
    );
    expect(screen.getByTestId('content-author-title').textContent).toBe(
      'Weekend counts'
    );
    cleanup();
  }
  mount(() => builder({ place: { screen: 'board' } }), PHONE);
  expect(
    screen
      .getByTestId('content-draft-save-status')
      .closest('[data-component="EditorStageStatus"]')?.textContent
  ).toContain('Puzzles · Saved on this device.');
  expect(
    screen
      .getByTestId('content-author-title')
      .closest('[data-component="EditorStageHeader"]')
  ).not.toBeNull();
});

test('the save line names saving, unsaved and saved', () => {
  const lines = [
    [{ saving: true, dirty: true, error: null }, 'Saving your draft…'],
    [
      { saving: false, dirty: true, error: null },
      'Your changes still need to be saved.',
    ],
    [
      { saving: false, dirty: false, error: null },
      'Saved on this device. Changes share when connected.',
    ],
  ] as const;
  for (const [save, line] of lines) {
    mount(() => builder({ save }));
    expect(screen.getByTestId('content-draft-save-status').textContent).toBe(
      line
    );
    cleanup();
  }
});

test('a failed save, a conflicting copy and a refused publication are said on every place', () => {
  for (const place of PLACES) {
    let retried = 0;
    mount(() =>
      builder({
        place,
        save: { saving: false, dirty: true, error: 'No room left.' },
        conflicted: true,
        refusal: <span data-testid="refusal">Refused</span>,
        confirms: <span data-testid="confirms" />,
        onSaveAgain: () => {
          retried += 1;
        },
      })
    );
    const root = screen.getByTestId('content-author');
    expect(screen.getByText('Your changes are still here')).toBeDefined();
    expect(screen.getByText('No room left.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Save again' }));
    expect(retried).toBe(1);
    expect(screen.getByTestId('content-author-conflict').textContent).toContain(
      'Another device saved a different copy of this draft.'
    );
    expect(root.contains(screen.getByTestId('refusal'))).toBe(true);
    expect(
      before(
        screen.getByTestId('refusal'),
        screen.getByTestId(OWN[place.screen])
      )
    ).toBe(true);
    expect(root.contains(screen.getByTestId('confirms'))).toBe(false);
    cleanup();
  }
});

test('the preview is disabled in the bar while there is nothing to preview or the builder is busy', () => {
  const disabled = () => buttonNamed('content-preview').disabled;
  mount(() => builder({ previewable: false }));
  expect(disabled()).toBe(true);
  cleanup();
  mount(() => builder({ disabled: true }));
  expect(disabled()).toBe(true);
  cleanup();
  mount(() => builder());
  expect(disabled()).toBe(false);
});

test('loading, denied, gone and missing are states of their own, each with a way on', () => {
  mount(() => builder({ status: 'loading' }));
  expect(document.querySelector('[data-component="LoadingState"]')).not.toBe(
    null
  );
  expect(screen.queryByTestId('content-author')).toBeNull();
  cleanup();
  let returned = 0;
  for (const [status, title] of [
    ['gone', 'This draft is no longer here'],
    ['missing', 'This draft is not available on this device'],
  ] as const) {
    mount(() =>
      builder({
        status,
        onReturnToLibrary: () => {
          returned += 1;
        },
      })
    );
    expect(screen.getByText(title)).toBeDefined();
    expect(screen.queryByTestId('content-author')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Return to puzzles' }));
    cleanup();
  }
  expect(returned).toBe(2);
});

// regression: builder-playtest-remounts
test('in the steps, the playtest is drawn again only when its place changes', () => {
  const [validation, setValidation] = createSignal<
    'unchecked' | 'valid' | 'invalid' | null
  >('unchecked');
  const [proven, setProven] = createSignal(false);
  const seen: boolean[] = [];
  mount(() => (
    <ContentPublicationControlsView
      copyState={{ kind: 'draft' }}
      kind="puzzle"
      validation={validation()}
      validationMessage=""
      proven={proven()}
      pending={null}
      published={false}
      disabled={false}
      onValidate={resolved}
      onPublish={resolved}
      onViewPublication={() => undefined}
      onWithdraw={() => undefined}
      before={(isNext) => {
        seen.push(isNext());
        return <span data-testid="playtest" />;
      }}
    />
  ));
  setValidation(null);
  flush();
  setValidation('invalid');
  flush();
  setValidation('unchecked');
  flush();
  expect(seen).toEqual([true]);
  setProven(true);
  flush();
  setValidation('valid');
  flush();
  expect(seen).toEqual([true, false]);
  expect(screen.getAllByTestId('playtest').length).toBe(1);
});

test('a failed save or a conflicting copy leads the bar instead of the next step', () => {
  const opened: Place[] = [];
  mount(() =>
    builder({
      conflicted: true,
      standing: { kind: 'playtest' },
      onOpen: (place) => opened.push(place),
    })
  );
  const next = screen.getByTestId('content-author-next');
  expect(next.textContent).toBe('Choose a copy');
  fireEvent.click(next);
  expect(opened).toEqual([{ screen: 'copies' }]);
  cleanup();
  mount(() =>
    builder({
      standing: { kind: 'playtest' },
      save: { saving: false, dirty: true, error: 'Offline.' },
    })
  );
  expect(screen.queryByTestId('content-author-next')).toBeNull();
  const filled = [
    ...document.querySelectorAll(
      '[data-component="Button"][data-variant="solid"]'
    ),
  ];
  expect(filled.map((button) => button.textContent)).toEqual(['Save again']);
});

test('the board leads out of the builder and the preview back to the board', () => {
  let left = 0;
  mount(() =>
    builder({
      onLeave: () => {
        left += 1;
      },
    })
  );
  fireEvent.click(screen.getByTestId('content-author-leave'));
  expect(left).toBe(1);
  cleanup();
  const opened: Place[] = [];
  mount(() =>
    builder({
      place: { screen: 'preview', puzzleId: null },
      onOpen: (to) => opened.push(to),
    })
  );
  fireEvent.click(screen.getByTestId('content-step-done'));
  expect(opened).toEqual([{ screen: 'board' }]);
});

test('a denied builder says why and leads back to the puzzles', () => {
  let returned = 0;
  mount(() =>
    builder({
      denial: {
        icon: () => null,
        title: 'Only the author can edit this draft',
        dataSet: { testid: 'permission-denial' },
      },
      onReturnToLibrary: () => {
        returned += 1;
      },
    })
  );
  expect(screen.getByTestId('permission-denial')).toBeDefined();
  fireEvent.click(screen.getByTestId('content-author-return'));
  expect(returned).toBe(1);
});
