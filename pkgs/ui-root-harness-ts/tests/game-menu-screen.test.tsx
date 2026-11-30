/** @jsxImportSource @solidjs/web */

import { describe, expect, mock, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderWithI18n as render } from '@pkgs/bun-test-solid-client-ts/render';
import { GameMenuScreen } from '@pkgs/ui-root-client-ts/game-menu-screen';
import {
  FriendsArt,
  HistoryArt,
  SearchArt,
} from '@pkgs/ui-root-client-ts/illustration';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';

/** Connect Four's menu: two ways to play and one look back. */
function threeChoices(width: number) {
  return render(() => (
    <ThemeProvider fixedLayout={{ width, height: 900 }}>
      <GameMenuScreen
        screenId="game-home"
        title="Connect Four"
        motif="discs"
        choices={[
          {
            key: 'game-session',
            title: 'Play with friends',
            caption: 'With the people in this space, or bots',
            icon: FriendsArt,
            dataSet: { testid: 'choice-play' },
            onClick: () => undefined,
          },
          {
            key: 'matchmaking',
            title: 'Find an opponent',
            caption: 'Meet another Connect Four player',
            icon: SearchArt,
            dataSet: { testid: 'choice-find' },
            onClick: () => undefined,
          },
          {
            key: 'history',
            title: 'History and stats',
            caption: 'Review your games, wins and draws',
            icon: HistoryArt,
            dataSet: { testid: 'choice-history' },
            onClick: () => undefined,
          },
        ]}
      />
    </ThemeProvider>
  ));
}

function menu(width: number, onPlay: () => void) {
  return render(() => (
    <ThemeProvider fixedLayout={{ width, height: 900 }}>
      <GameMenuScreen
        screenId="game-home"
        title="Connect Four"
        motif="discs"
        subtitle="Drop discs and line up four"
        choices={[
          {
            key: 'game-session',
            title: 'Play with friends or bots',
            caption: 'Choose who plays',
            icon: FriendsArt,
            dataSet: { testid: 'choice-play' },
            onClick: onPlay,
          },
          {
            key: 'history',
            title: 'History and stats',
            icon: HistoryArt,
            dataSet: { testid: 'choice-history' },
            onClick: () => undefined,
          },
        ]}
      />
    </ThemeProvider>
  ));
}

const CSS = readFileSync(
  join(
    import.meta.dirname,
    '../../ui-root-client-ts/src/game-menu-screen/game-menu-screen.module.css'
  ),
  'utf8'
);

/** The declarations of one rule of the menu's stylesheet. */
function body(selector: string): string {
  const start = CSS.indexOf(`${selector} {`);
  return CSS.slice(start, CSS.indexOf('}', start));
}

describe('GameMenuScreen', () => {
  test('wide: the game heads its menu and all destinations are peers', () => {
    const onPlay = mock(() => undefined);
    const view = menu(1440, onPlay);
    expect(view.getByRole('heading', { level: 1 }).textContent).toBe(
      'Connect Four'
    );
    expect(view.queryByText('Drop discs and line up four')).toBeNull();
    const play = view.getByTestId('choice-play');
    expect(play.getAttribute('data-emphasis')).toBeNull();
    expect(play.getAttribute('data-component')).toBe('GameMenuChoice');
    expect(play.closest('ul')).toBe(view.getByRole('list'));
    expect(play.textContent).toContain('Play with friends or bots');
    expect(play.textContent).not.toContain('Choose who plays');
    fireEvent.click(play);
    expect(onPlay).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  // regression: game-menu-history-weighs-as-play
  test('wide: history follows play in the same list', () => {
    const view = menu(1440, () => undefined);
    const history = view.getByTestId('choice-history');
    const play = view.getByTestId('choice-play');
    expect(history.closest('ul')).toBe(play.closest('ul'));
    expect(history.getAttribute('data-emphasis')).toBeNull();
    expect(history.getAttribute('data-component')).toBe('GameMenuChoice');
    view.unmount();
  });

  // regression: game-menu-history-row-styled-apart
  test('wide: history has the same card style as play', () => {
    const view = threeChoices(1440);
    const history = view.getByTestId('choice-history');
    expect(history.className).toBe(view.getByTestId('choice-find').className);
    expect(history).not.toHaveAttribute('data-emphasis');
    const tile = body('.tile');
    expect(tile).toContain('background: var(--ui-color-surface);');
    expect(tile).toContain('solid var(--ui-color-border);');
    expect(tile).toContain('border-radius: var(--ui-radius-control);');
    expect(tile).toContain('padding: var(--ui-space-3) var(--ui-space-6);');
    expect(tile).toContain('min-height: 64px;');
    expect(CSS).not.toContain('[data-emphasis');
    view.unmount();
  });

  // regression: game-menu-recommended-badge-detached
  test('wide: a row is one line across with no tag', () => {
    const view = threeChoices(1440);
    const find = view.getByTestId('choice-find');
    expect(find.querySelector('[data-component="Badge"]')).toBeNull();
    expect(find.children).toHaveLength(3);
    view.unmount();
  });

  // regression: game-menu-lead-empty-top
  test("wide: a row reads across, its chevron on its words' axis", () => {
    const rule = body('.tile');
    expect(rule).toContain('flex-direction: row');
    expect(rule).toContain('align-items: center');
  });

  // regression: game-menu-first-tile-tinted
  test('every row wears the same card surface', () => {
    expect(CSS).not.toContain(':first-child');
    expect(CSS).not.toContain('--ui-color-primary-strong');
    const view = threeChoices(1440);
    const play = view.getByTestId('choice-play');
    expect(play).not.toHaveAttribute('data-emphasis');
    expect(play.className).toBe(view.getByTestId('choice-find').className);
    const tile = body('.tile');
    expect(tile).toContain('width: 100%;');
    expect(tile).toContain('color: var(--ui-color-text);');
    expect(tile).toContain('background: var(--ui-color-surface);');
    view.unmount();
  });

  test('phone: the same choices in equal rows', () => {
    const view = menu(390, () => undefined);
    expect(view.getByTestId('choice-play').getAttribute('data-component')).toBe(
      'GameMenuChoice'
    );
    expect(view.queryByText('Drop discs and line up four')).toBeNull();
    view.unmount();
  });

  // regression: game-menu-primary-emphasis-differs-by-size
  // regression: game-menu-equal-emphasis
  test('every destination has equal emphasis, on every size', () => {
    for (const width of [1440, 390]) {
      const view = threeChoices(width);
      expect(
        view.getByTestId('choice-play').getAttribute('data-emphasis')
      ).toBeNull();
      const find = view.getByTestId('choice-find');
      expect(find.getAttribute('data-emphasis')).toBeNull();
      expect(find.querySelector('[data-emphasis="primary"]')).toBeNull();
      expect(
        view.container.querySelectorAll('[data-emphasis="primary"]')
      ).toHaveLength(0);
      expect(view.queryByText('Recommended')).toBeNull();
      expect(view.getByTestId('choice-history')).not.toHaveAttribute(
        'data-emphasis'
      );
      for (const id of ['choice-play', 'choice-find', 'choice-history']) {
        const artwork = view.getByTestId(id).firstElementChild;
        expect(artwork?.tagName).toBe('IMG');
        expect(artwork).toHaveAttribute('width', '48');
        expect(artwork).toHaveAttribute('alt', '');
      }
      view.unmount();
    }
  });

  // regression: game-menu-uneven-hierarchy
  // regression: game-menu-lead-tall-empty
  // regression: game-menu-history-orphaned
  // regression: game-menu-history-floats-at-hero
  test.each([390, 1440])(
    'at %ipx every choice is a sibling in its original order',
    (width) => {
      const view = threeChoices(width);
      const list = view.getByRole('list');
      expect(Array.from(list.children, (row) => row.textContent)).toEqual([
        'Play with friends',
        'Find an opponent',
        'History and stats',
      ]);
      expect(view.queryByRole('button', { name: 'More' })).toBeNull();
      view.unmount();
    }
  );

  test('a single play option uses the ordinary row', () => {
    const view = render(() => (
      <ThemeProvider fixedLayout={{ width: 390, height: 900 }}>
        <GameMenuScreen
          screenId="game-home"
          title="Numberlink"
          motif="paths"
          choices={[
            {
              key: 'library',
              title: 'Puzzles and packs',
              icon: FriendsArt,
              dataSet: { testid: 'choice-library' },
              onClick: () => undefined,
            },
          ]}
        />
      </ThemeProvider>
    ));
    expect(
      view.getByTestId('choice-library').getAttribute('data-emphasis')
    ).toBeNull();
    view.unmount();
  });

  // regression: game-menu-recommended-own-line
  // regression: game-menu-recommended-splits-sentence
  // regression: game-menu-tag-uneven-rows
  test('phone: every row is its title over its caption, with no tag anywhere', () => {
    const view = threeChoices(390);
    expect(
      view.queryByText('With the people in this space, or bots')
    ).toBeNull();
    expect(view.getByText('Play with friends')).toBeTruthy();
    for (const id of ['choice-play', 'choice-find', 'choice-history'])
      expect(
        view.getByTestId(id).querySelector('[data-component="Badge"]')
      ).toBeNull();
    view.unmount();
  });
});
