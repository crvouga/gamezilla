import { afterEach, beforeEach, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { KeyRoundIcon } from '@pkgs/ui-root-client-ts/icons';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import type { Screen } from './content-library-fixtures';
import { buttonNamed, PLACES, renderPlace } from './content-library-fixtures';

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
