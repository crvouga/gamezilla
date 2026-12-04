import { afterEach, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import type { Place } from './content-builder-fixtures';
import {
  before,
  builder,
  DESKTOP,
  mount,
  OWN,
  PHONE,
  PLACES,
  publication,
  STANDINGS,
  variants,
} from './content-builder-fixtures';

afterEach(cleanup);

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
