import { afterEach, expect, test } from 'bun:test';
import { PublicationSteps } from '@libs/puzzle-publication-client-ts/content-publication-steps';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import {
  builder,
  lead,
  mount,
  publication,
} from './content-publication-fixtures';

afterEach(cleanup);

// regression: builder-unopenable-draft-told-to-correct
test('the next step for a draft the game cannot play does not promise corrections the editor may not list', () => {
  mount(() => publication({ playable: false }));
  const status = screen.getByTestId('content-publication-status').textContent;
  expect(status).not.toContain('corrections');
  expect(status).toBe('Next: fix the draft as the editor says, then playtest.');
});

// regression: builder-preview-open-while-unplayable
test('Preview waits while the game cannot play the draft', () => {
  mount(() => builder({ place: { screen: 'board' }, previewable: false }));
  expect(screen.getByTestId('content-preview').hasAttribute('disabled')).toBe(
    true
  );
  cleanup();
  mount(() => builder({ place: { screen: 'board' } }));
  expect(screen.getByTestId('content-preview').hasAttribute('disabled')).toBe(
    false
  );
});

test('withdrawing only asks: the confirmation belongs to the shell', () => {
  let asked = 0;
  mount(() =>
    publication({
      validation: 'valid',
      proven: true,
      published: true,
      copyState: { kind: 'edition', current: true },
      onWithdraw: () => {
        asked += 1;
      },
    })
  );
  fireEvent.click(screen.getByTestId('content-withdraw'));
  expect(asked).toBe(1);
  expect(screen.queryByTestId('content-withdraw-confirm')).toBeNull();
});

test('a draft the game cannot play leads with fixing its board', () => {
  const fixed: string[] = [];
  mount(() =>
    publication({ playable: false, onFix: (where) => fixed.push(where) })
  );
  expect(lead()).toBe(screen.getByTestId('content-author-fix-board'));
  fireEvent.click(lead());
  expect(fixed).toEqual(['board']);
});

test('a failed check offers the details and the board, where it is fixed', () => {
  const fixed: string[] = [];
  mount(() =>
    publication({
      proven: true,
      validation: 'invalid',
      validationMessage: 'The target must be a number from 2 to 9.',
      onFix: (where) => fixed.push(where),
    })
  );
  const finding = screen.getByTestId('content-validation-finding');
  expect(finding.textContent).toContain('The target must be a number');
  fireEvent.click(screen.getByTestId('content-fix-details'));
  fireEvent.click(screen.getByTestId('content-fix-board'));
  expect(fixed).toEqual(['details', 'board']);
});

test('a publish denial is said under the Publish step, not as its name', () => {
  mount(() =>
    publication({
      publishDenial: {
        icon: () => null,
        title: 'Publishing needs a verified account',
        dataSet: { testid: 'permission-denial' },
      },
    })
  );
  const steps = [
    ...screen.getByTestId('content-publication-steps').querySelectorAll('li'),
  ];
  expect(steps[2]?.contains(screen.getByTestId('permission-denial'))).toBe(
    true
  );
  expect(screen.queryByTestId('content-publish')).toBeNull();
  expect(steps[2]?.textContent).toContain('Publish');
});

test('a refused publication names the correction first, then publishing again', () => {
  const fixed: string[] = [];
  mount(() =>
    publication({
      proven: true,
      validation: 'valid',
      refused: true,
      onFix: (where) => fixed.push(where),
    })
  );
  expect(screen.queryByTestId('content-publication-status')).toBeNull();
  expect(screen.getByTestId('content-refusal-fixes').textContent).toContain(
    'Publishing did not go ahead. Your draft is kept. Correct the draft, then publish again.'
  );
  expect(screen.getByTestId('content-publish').textContent).toBe(
    'Publish again'
  );
  fireEvent.click(screen.getByTestId('content-fix-board'));
  expect(fixed).toEqual(['board']);
});

test('a failed check leads with the place that fixes it, then Validate again', () => {
  const fixed: string[] = [];
  mount(() =>
    publication({
      proven: true,
      validation: 'invalid',
      validationMessage: 'The target must be a number from 2 to 9.',
      fixTarget: 'board',
      onFix: (where) => fixed.push(where),
    })
  );
  expect(lead()).toBe(screen.getByTestId('content-author-fix-board'));
  expect(lead().textContent).toBe('Edit board');
  expect(screen.getByTestId('content-validate').textContent).toBe(
    'Validate again'
  );
  fireEvent.click(lead());
  expect(fixed).toEqual(['board']);
});

test('a refusal naming its finding says why and leads with its correction', () => {
  mount(() =>
    publication({
      proven: true,
      validation: 'valid',
      refused: true,
      refusalIssue: 'UNSOLVABLE',
      fixTarget: 'board',
      onFix: () => undefined,
    })
  );
  expect(lead()).toBe(screen.getByTestId('content-author-fix-board'));
  expect(screen.getByTestId('content-refusal-fixes').textContent).toBe(
    'Publishing did not go ahead: the game cannot finish the puzzle from its board. Your draft is kept. Correct the board and playtest it, then publish again.'
  );
  const steps = [
    ...screen.getByTestId('content-publication-steps').querySelectorAll('li'),
  ];
  expect(steps[2]?.contains(screen.getByTestId('content-publish'))).toBe(true);
  expect(steps[2]?.textContent).toBe('3Publish againLocked');
  expect(steps[2]?.getAttribute('data-state')).toBe('upcoming');
  expect(screen.getByTestId('content-publish').getAttribute('data-face')).toBe(
    'locked'
  );
});

// regression: publication-lead-redrawn-mid-press
test('the leading playtest stays the same button while the steps update', () => {
  const [playable, setPlayable] = createSignal<boolean | undefined>(undefined);
  let drawn = 0;
  mount(() => (
    <PublicationSteps
      kind="puzzle"
      validation="unchecked"
      proven={false}
      waitingOn={[]}
      next="playtest"
      progress={undefined}
      playable={playable()}
      onFix={() => undefined}
      playtest={(lead) => {
        if (lead) drawn += 1;
        return <button type="button" data-testid={`playtest-${lead}`} />;
      }}
      validate={() => <button type="button" />}
      publish={() => <button type="button" />}
    />
  ));
  const button = screen.getByTestId('playtest-true');
  setPlayable(true);
  flush();
  expect(screen.getByTestId('playtest-true')).toBe(button);
  expect(drawn).toBe(1);
});
