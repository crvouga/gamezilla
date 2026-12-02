import { afterEach, expect, test } from 'bun:test';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import {
  builder,
  DESKTOP,
  lead,
  mount,
  PHONE,
  publication,
  states,
} from './content-publication-fixtures';

afterEach(cleanup);

// regression: builder-publish-states-scattered
test("a puzzle's steps read in order, each marked done, next or later", () => {
  mount(() => publication({ proven: true }));
  const track = screen.getByTestId('content-publication-steps');
  expect(track.getAttribute('data-component')).toBe('StepTrack');
  expect(states()).toEqual(['done', 'current', 'upcoming']);
  const steps = [...track.querySelectorAll('li')];
  expect(steps[0]?.contains(screen.getByTestId('playtest'))).toBe(true);
  expect(steps[1]?.textContent).toContain('Validate');
  expect(steps[2]?.contains(screen.getByTestId('content-publish'))).toBe(true);
  expect(steps[1]?.getAttribute('aria-current')).toBe('step');
  expect(screen.getByTestId('content-publication-status').textContent).toBe(
    'Next: validate the draft, then publish it.'
  );
});

// regression: builder-no-dominant-next-action
test('the next step leads, filled, over the steps', () => {
  mount(() => publication({ proven: true }));
  expect(lead()).toBe(screen.getByTestId('content-validate'));
  const status = screen.getByTestId('content-publication-status');
  const track = screen.getByTestId('content-publication-steps');
  const follows = (a: Element, b: Element): boolean =>
    (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  expect(follows(lead(), status)).toBe(true);
  expect(follows(status, track)).toBe(true);
});

// regression: builder-wide-lead-cut-at-fold
test('the lead action and the line saying why share one row', () => {
  mount(() => publication({ proven: true }));
  const status = screen.getByTestId('content-publication-status');
  expect(lead().parentElement).toBe(status.parentElement);
  expect(status.parentElement?.className).toContain('flex-wrap');
});

test('a checked, proven puzzle has Publish as its one next step', () => {
  mount(() => publication({ proven: true, validation: 'valid' }));
  expect(states()).toEqual(['done', 'done', 'current']);
  expect(screen.getByTestId('content-validation-passed')).toBeDefined();
  expect(lead()).toBe(screen.getByTestId('content-publish'));
});

// regression: builder-locked-steps-look-enabled
// regression: builder-stepper-hard-to-parse
test('steps that wait are locked, say so in a word, and still press', async () => {
  let published = 0;
  mount(() =>
    publication({
      onPublish: async () => {
        published += 1;
      },
    })
  );
  expect(states()).toEqual(['current', 'upcoming', 'upcoming']);
  expect(lead()).toBe(screen.getByTestId('playtest'));
  const steps = [
    ...screen.getByTestId('content-publication-steps').querySelectorAll('li'),
  ];
  for (const [index, id, line] of [
    [1, 'content-validate', '2ValidateLocked'],
    [2, 'content-publish', '3PublishLocked'],
  ] as const) {
    const button = screen.getByTestId(id);
    expect(button.getAttribute('data-face')).toBe('locked');
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(button.querySelector('svg')).not.toBeNull();
    expect(steps[index]?.textContent).toBe(line);
    expect(steps[index]?.textContent).not.toContain('After');
  }
  fireEvent.click(screen.getByTestId('content-publish'));
  await Promise.resolve();
  expect(published).toBe(1);
});

// regression: pack-builder-blocker-unnamed
test('a pack waits on its draft puzzles first, names them, and opens the first', () => {
  let opened = 0;
  mount(() =>
    publication({
      kind: 'pack',
      before: undefined,
      waitingOn: ['Count to nine'],
      onOpenWaiting: () => {
        opened += 1;
      },
    })
  );
  expect(states()).toEqual(['current', 'upcoming', 'upcoming']);
  expect(screen.getByTestId('content-pack-puzzles-step').textContent).toBe(
    '1Publish puzzlesNext'
  );
  // regression: pack-publish-dependency-exposed
  expect(screen.getByTestId('content-publication-status').textContent).toBe(
    '1 puzzle is still a draft. Publish it, then the pack.'
  );
  expect(lead()).toBe(screen.getByTestId('content-open-waiting'));
  // regression: pack-lead-awkward-wording
  expect(lead().textContent).toBe('Finish Count to nine');
  fireEvent.click(lead());
  expect(opened).toBe(1);
  for (const id of ['content-validate', 'content-publish'])
    expect(screen.getByTestId(id).getAttribute('data-face')).toBe('locked');
  const steps = [
    ...screen.getByTestId('content-publication-steps').querySelectorAll('li'),
  ];
  expect(steps[1]?.textContent).toBe('2ValidateLocked');
  expect(steps[2]?.textContent).toBe('3PublishLocked');
});

// regression: builder-playtest-next-while-unplayable
test('a draft the game cannot play names its corrections, not the playtest, as next', () => {
  mount(() => publication({ playable: false }));
  expect(screen.getByTestId('content-publication-status').textContent).toBe(
    'Next: fix the draft as the editor says, then playtest.'
  );
  const playtest = screen
    .getByTestId('content-publication-steps')
    .querySelector('li');
  expect(playtest?.getAttribute('data-state')).toBe('current');
  expect(playtest?.textContent).toBe('1PlaytestFix first');
});

// regression: builder-phone-next-step-below-fold
// regression: builder-phone-next-action-quiet
// regression: builder-phone-publish-card-buries-stage
for (const [size, name] of [
  [PHONE, 'a phone'],
  [DESKTOP, 'a desktop'],
] as const)
  test(`on ${name} the board's one filled command is the next step, and it opens the publish screen`, () => {
    const opened: string[] = [];
    mount(
      () =>
        builder({
          place: { screen: 'board' },
          onOpen: (place) => opened.push(place.screen),
        }),
      size
    );
    expect(screen.queryByTestId('content-author-publish')).toBeNull();
    const next = screen.getByTestId('content-open-publish');
    expect(next.getAttribute('data-variant')).toBe('solid');
    expect(next.textContent).toBe('Playtest');
    expect(
      document.querySelectorAll(
        '[data-component="Button"][data-variant="solid"]'
      )
    ).toHaveLength(1);
    expect(
      screen.getByTestId('editor').compareDocumentPosition(next) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    fireEvent.click(next);
    expect(opened).toEqual(['publish']);
  });

for (const [size, name] of [
  [PHONE, 'a phone'],
  [DESKTOP, 'a desktop'],
] as const)
  test(`on ${name} the publish screen holds the lead, why it is next, and the steps in order`, () => {
    mount(() => builder(), size);
    const publish = screen.getByTestId('content-author-publish');
    const playtest = screen.getByTestId('playtest');
    expect(lead()).toBe(playtest);
    expect(publish.contains(playtest)).toBe(true);
    expect(
      publish.contains(screen.getByTestId('content-publication-status'))
    ).toBe(true);
    expect(
      publish.contains(screen.getByTestId('content-publication-steps'))
    ).toBe(true);
    expect(
      document.querySelector('[data-component="ScreenIntroActions"]')
    ).toBeNull();
    expect(screen.queryByTestId('editor')).toBeNull();
  });
