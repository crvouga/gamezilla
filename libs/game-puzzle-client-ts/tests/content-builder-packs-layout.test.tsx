import { afterEach, expect, test } from 'bun:test';
import { ContentPackEditorView } from '@libs/puzzle-pack-builder-client-ts/content-pack-editor-view';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import {
  before,
  builder,
  DESKTOP,
  mount,
  PHONE,
  row,
} from './content-builder-fixtures';

afterEach(cleanup);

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
  expect(order.closest('[data-testid="content-pack-editor"]')).not.toBeNull();
  expect(order.parentElement?.className).toContain('grid');
});

test('the board warning follows the editor and leaves the save line in place', () => {
  mount(() =>
    builder({ kind: 'puzzle', place: { screen: 'board' }, playable: false })
  );
  const status = screen
    .getByTestId('content-draft-save-status')
    .closest('[data-component="EditorStageStatus"]');
  expect(status?.textContent).toBe('Board · Saved on this device.');
  expect(
    before(
      screen.getByTestId('editor'),
      screen.getByTestId('content-author-board-unplayable')
    )
  ).toBe(true);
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

test('filtering the catalogue keeps the ordered list in place and adds the selected revision', () => {
  const added: string[] = [];
  mount(() => (
    <ContentPackEditorView
      readable
      count={1}
      order={<span data-testid="kept-row">First</span>}
      candidates={[
        { id: 'river', title: 'River bend', caption: '' },
        { id: 'valley', title: 'Valley', caption: '' },
      ]}
      onAdd={(id) => added.push(id)}
      addDisabled={false}
    />
  ));
  const row = screen.getByTestId('kept-row');
  const search = screen.getByRole('searchbox', {
    name: 'Find a published puzzle',
  });
  fireEvent.input(search, { target: { value: '  RIVER ' } });
  expect(screen.queryByTestId('content-add-puzzle-valley')).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Add River bend to the pack' })
  );
  expect(added).toEqual(['river']);
  fireEvent.input(search, { target: { value: 'No such puzzle' } });
  expect(screen.getByText('No matching puzzles.')).toBeDefined();
  expect(screen.getByTestId('kept-row')).toBe(row);
  fireEvent.input(search, { target: { value: '' } });
  expect(screen.getByTestId('content-add-puzzle-valley')).toBeDefined();
});
