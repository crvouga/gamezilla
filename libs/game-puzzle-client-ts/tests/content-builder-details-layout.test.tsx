import { afterEach, expect, test } from 'bun:test';
import { ContentPublicationControlsView } from '@libs/puzzle-publication-client-ts/content-publication-controls-view';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import type { Place } from './content-builder-fixtures';
import {
  builder,
  buttonNamed,
  mount,
  PHONE,
  PLACE_NAMES,
  PLACES,
  publication,
  resolved,
} from './content-builder-fixtures';

afterEach(cleanup);

// regression: builder-step-two-left-of-step-one
test('the details form uses the same editor frame as every other step', () => {
  for (const place of PLACES) {
    mount(() => builder({ place }));
    expect(
      document.querySelector('[data-component="EditorStageScreen"]')
    ).not.toBeNull();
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

// regression: pack-builder-phone-list-buried
test('the shell shows on every place: the title, where it is, and the save line', () => {
  for (const place of PLACES.filter((each) => each.screen !== 'board')) {
    mount(() => builder({ place }), PHONE);
    const save = screen.getByTestId('content-draft-save-status');
    expect(save.getAttribute('role')).toBe('status');
    const intro = save.closest('[data-component="EditorStageHeader"]');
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
    [{ saving: true, dirty: true, error: null }, 'Saving…'],
    [{ saving: false, dirty: true, error: null }, 'Unsaved changes'],
    [{ saving: false, dirty: false, error: null }, 'Saved on this device.'],
  ] as const;
  for (const [save, line] of lines) {
    mount(() => builder({ save }));
    expect(screen.getByTestId('content-draft-save-status').textContent).toBe(
      line
    );
    cleanup();
  }
});

test('a failed save and a refused publication float over every place; the conflict stays in the shell', () => {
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
    const alerts = document.querySelector('[data-component="ToastStack"]');
    expect(
      alerts?.contains(screen.getByText('Your changes are still here'))
    ).toBe(true);
    expect(alerts?.contains(screen.getByText('No room left.'))).toBe(true);
    expect(alerts?.contains(screen.getByTestId('refusal'))).toBe(true);
    expect(root.contains(screen.getByTestId('refusal'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Save again' }));
    expect(retried).toBe(1);
    expect(screen.getByTestId('content-author-conflict').textContent).toContain(
      'Another device saved a different copy of this draft.'
    );
    expect(root.contains(screen.getByTestId('content-author-conflict'))).toBe(
      true
    );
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
  fireEvent.click(screen.getByTestId('permission-denial-action'));
  expect(returned).toBe(1);
});
