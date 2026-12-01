import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GamePlayerBar } from '@pkgs/game-ui-client-ts/game-player-bar';
import { GameActions, GameSection } from '@pkgs/game-ui-client-ts/game-section';
import { GameStat } from '@pkgs/game-ui-client-ts/game-stat';
import { PuzzleScreen } from '@pkgs/game-ui-client-ts/puzzle-screen';
import { ProgressBar } from '@pkgs/ui-root-client-ts/progress-bar';
import { screen } from '@solidjs/testing-library';
import { renderUi } from './render';

const UI_SOURCE_ROOTS = [
  'ui-root-client-ts',
  'game-ui-client-ts',
  'game-board-ui-client-ts',
  'space-ui-client-ts',
].map((name) => join(import.meta.dirname, '../../' + name + '/src'));
const uiPath = (file: string): string =>
  UI_SOURCE_ROOTS.map((dir) => join(dir, file)).find((path) =>
    existsSync(path)
  ) ?? join(UI_SOURCE_ROOTS[0] ?? '', file);

function rule(file: string, selector: string): string {
  const css = readFileSync(uiPath(file), 'utf8');
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no rule ${selector}`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
}

describe('game surfaces', () => {
  // regression: setup-board-preview-floats-beside-card
  // regression: setup-preview-jammed-in-card
  test('a section pairs its picture in a card of its own, before the section', () => {
    renderUi(() => (
      <GameSection
        title="Players"
        media={<div data-testid="preview">board</div>}
        footer={<button type="button">Start game</button>}
      >
        <p>avery</p>
      </GameSection>
    ));
    const section = screen.getByRole('region', { name: 'Players' });
    expect(section.getAttribute('data-section-media')).toBe('true');
    const preview = screen.getByTestId('preview');
    expect(section.contains(preview)).toBe(false);
    const pair = section.parentElement;
    expect(pair?.getAttribute('data-component')).toBe('GameSectionPair');
    expect(pair?.firstElementChild?.contains(preview)).toBe(true);
    expect(pair?.lastElementChild).toBe(section);
    expect(
      section.contains(screen.getByRole('button', { name: 'Start game' }))
    ).toBe(true);
    const css = readFileSync(
      uiPath('game-section/game-section.module.css'),
      'utf8'
    );
    expect(css).toMatch(
      /@container game-section \(min-width: 40rem\)\s*\{\s*\.sectionPair\s*\{[^}]*align-items: stretch/
    );
    // regression: setup-pair-measures-itself
    expect(pair?.parentElement?.getAttribute('data-section-media')).toBe(
      'true'
    );
    const room = css.slice(css.indexOf('.sectionRoom {'));
    expect(room.slice(0, room.indexOf('}'))).toContain(
      'container: game-section / inline-size'
    );
    const grid = css.slice(css.indexOf('.sectionPair {'));
    expect(grid.slice(0, grid.indexOf('}'))).not.toContain('container');
  });

  // regression: setup-phone-preview-leads-players
  test("a phone's setup picture is a slim row, the thumbnail beside its label", () => {
    const media = rule('game-section/game-section.module.css', '.sectionMedia');
    const pairCss = readFileSync(
      uiPath('game-section/game-section.module.css'),
      'utf8'
    );
    const wide = pairCss.slice(
      pairCss.indexOf('@container game-section (min-width: 40rem)')
    );
    expect(wide).toMatch(/\.sectionMedia \{[^}]*gap: var\(--ui-space-4\);/);
    expect(media).toContain('--game-board-preview-measure: 48px');
    const pair = readFileSync(
      uiPath('game-section/game-section.module.css'),
      'utf8'
    );
    expect(pair).toMatch(
      /@container game-section \(max-width: 39\.99rem\)\s*\{\s*\.sectionPair \.sectionMedia \[data-preview="true"\]\s*\{[^}]*flex-direction: row/
    );
  });

  // regression: phone-three-players-two-rows
  // regression: light-cycles-phone-chips-tall
  // regression: light-cycles-rider-cards-uneven
  test('players on a phone share one row when two, rows of two from three', () => {
    const css = readFileSync(
      uiPath('game-player-rail/game-player-rail.module.css'),
      'utf8'
    );
    const phone = css.slice(
      css.indexOf('@container game-column (max-width: 879px)')
    );
    const rail = phone.slice(phone.indexOf('.playerRail {'));
    const oneRow = rail.slice(0, rail.indexOf('}'));
    expect(oneRow).toMatch(/grid-auto-flow: column;/);
    expect(oneRow).toMatch(/grid-auto-columns: minmax\(0, 1fr\);/);
    expect(oneRow).not.toMatch(/overflow-x: auto;/);
    expect(phone).not.toContain('.playerRail:has(> :nth-child(4)) {');
    const three = phone.slice(
      phone.indexOf('.playerRail:has(> :nth-child(3)) {')
    );
    expect(three.slice(0, three.indexOf('}'))).toMatch(
      /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[\s\S]*grid-auto-flow: row;/
    );
    expect(
      rule(
        'game-player-rail/game-player-rail.module.css',
        '  .playerRail .chipFacts'
      )
    ).toMatch(/flex-wrap: wrap;[\s\S]*overflow: hidden;/);
  });

  test('beside a narrow board four or more chips stand in rows of two', () => {
    const css = readFileSync(
      uiPath('game-session-layout/game-session-layout.module.css'),
      'utf8'
    );
    expect(
      rule(
        'game-session-layout/game-session-layout.module.css',
        '.participants'
      )
    ).toContain('container: game-participants / inline-size;');
    const narrow = css.slice(
      css.indexOf('@container game-participants (max-width: 36rem)')
    );
    const rows = narrow.slice(0, narrow.indexOf('}'));
    expect(rows).toContain(
      '.participants > [role="list"]:has(> :nth-child(4))'
    );
    expect(rows).toMatch(
      /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/
    );
  });

  // regression: battleship-phone-targets-small
  test("a phone's Battleship grid gives its room to the targets", () => {
    const css = readFileSync(
      uiPath('cell-grid-board/cell-grid-board-battleship.module.css'),
      'utf8'
    );
    const phone = css.slice(
      css.indexOf('@container game-column (max-width: 879px)')
    );
    const selector = '.board[data-fill="true"][data-board-theme="battleship"]';
    const start = phone.indexOf(`${selector} {`);
    expect(start).toBeGreaterThanOrEqual(0);
    const grid = phone.slice(start, phone.indexOf('}', start));
    expect(grid).toContain(selector);
    expect(grid).toContain(
      'grid-template-columns: repeat(var(--cell-grid-columns), minmax(0, 1fr))'
    );
    expect(grid).toContain('gap: var(--ui-space-hairline)');
    expect(grid).toContain('padding: var(--ui-space-1)');
  });

  test('a section with no picture keeps its plain body', () => {
    renderUi(() => (
      <GameSection title="Players">
        <p>avery</p>
      </GameSection>
    ));
    const section = screen.getByRole('region', { name: 'Players' });
    expect(section.getAttribute('data-section-media')).toBe('false');
  });

  test("the game's commands close the record's own card, and the rail is as tall as what it holds", () => {
    renderUi(() => (
      <GameSection
        title="Game record"
        footer={
          <GameActions>
            <button type="button">Offer draw</button>
          </GameActions>
        }
      >
        <p>1 e4 e5</p>
      </GameSection>
    ));
    const section = screen.getByRole('region', { name: 'Game record' });
    expect(section.contains(screen.getByRole('button'))).toBe(true);
    const rail = rule(
      'game-ui.module.css',
      '  .layout[data-has-stage="true"][data-has-aside="true"] > .rail'
    );
    expect(rail).toMatch(/align-self:\s*start;/);
    expect(readFileSync(uiPath('game-ui.module.css'), 'utf8')).not.toContain(
      '.railFoot'
    );
  });

  // regression: rating-track-invisible-dark
  test('a progress track is the line tone, never the sunken well', () => {
    renderUi(() => <ProgressBar size="sm" progress={7 / 12} />);
    const track = screen.getByRole('progressbar');
    expect(track.className).toMatch(/\bbg-border\b/);
    expect(track.className).not.toMatch(/\bbg-surface-muted\b/);
  });

  // regression: setup-change-player-truncated-on-phone
  test("a phone seat's toggle sits under the name, beside the seat's own controls", () => {
    renderUi(
      () => (
        <GamePlayerBar
          density="compact"
          name="Bot (medium)"
          options={<p>Choices</p>}
          optionsLabel="Change player"
          optionsPlacement="below"
          optionsDataSet={{ testid: 'toggle' }}
        >
          <button type="button">I'm not ready</button>
        </GamePlayerBar>
      ),
      { width: 390 }
    );
    const toggle = screen.getByTestId('toggle');
    expect(toggle.textContent).toBe('Change player');
    const below = toggle.parentElement;
    expect(below?.contains(screen.getByText("I'm not ready"))).toBe(true);
    expect(below?.contains(screen.getByText('Bot (medium)'))).toBe(false);
  });

  test("a wide seat's toggle stays at the row's far edge", () => {
    renderUi(() => (
      <GamePlayerBar
        density="compact"
        name="Bot (medium)"
        options={<p>Choices</p>}
        optionsLabel="Change player"
        optionsDataSet={{ testid: 'toggle' }}
      >
        <button type="button">I'm not ready</button>
      </GamePlayerBar>
    ));
    const row = screen.getByTestId('toggle').parentElement;
    expect(row?.contains(screen.getByText('Bot (medium)'))).toBe(true);
    expect(row?.contains(screen.getByText("I'm not ready"))).toBe(false);
  });

  // regression: puzzle-run-chips-break-margin
  test("a puzzle's title shows on every size, with its facts on its line", () => {
    for (const width of [390, 1440]) {
      const view = renderUi(
        () => (
          <PuzzleScreen
            screenId="puzzle"
            title="Puzzles"
            facts={<span data-testid="run">3 in a row</span>}
            actions={<button type="button">Hint</button>}
          >
            <div />
          </PuzzleScreen>
        ),
        { width }
      );
      const title = view.container.querySelector(
        '[data-component="PuzzleTitle"]'
      );
      expect(title?.textContent).toContain('Puzzles');
      expect(title?.contains(view.getByTestId('run'))).toBe(true);
      view.unmount();
    }
    const phone = rule('screen-layouts.module.css', '.title');
    expect(phone).not.toMatch(/clip-path/);
    expect(phone).toMatch(/padding-inline:\s*var\(--ui-space-lg\);/);
  });

  // regression: rating-progress-stops-short
  test("a stat's progress bar spans the stat", () => {
    renderUi(() => (
      <GameStat
        label="Provisional rating"
        value="1200"
        progress={7 / 12}
        progressLabel="7 of 12 rated games"
      />
    ));
    const bar = screen.getByRole('progressbar', {
      name: '7 of 12 rated games',
    });
    const holder = bar.closest('[data-component="ProgressBar"]')?.parentElement;
    expect(holder).toHaveClass('w-full');
    expect(holder?.className).not.toMatch(/max-w-/);
  });

  // regression: game-rail-short-of-edge
  test("the rail beside a wide board runs to the column's edge and its moves grow beside the board", () => {
    const css = readFileSync(uiPath('game-ui.module.css'), 'utf8');
    const wide = css.slice(
      css.indexOf('@container game-column (min-width: 880px)')
    );
    const head =
      '.layout[data-has-stage="true"][data-has-aside="true"],\n  .layout[data-has-stage="true"][data-has-setup="true"] {\n';
    const grids = wide
      .split(head)
      .slice(1)
      .map((body) => body.slice(0, body.indexOf('}')));
    const columns = grids.find((body) =>
      body.includes('grid-template-columns')
    );
    expect(columns).toMatch(
      /grid-template-columns:\s*minmax\(0, var\(--game-board-measure\)\)\s*minmax\(280px, 1fr\);/
    );
    const table = wide.slice(
      wide.indexOf('> .rail\n    [data-layout="table"] {')
    );
    expect(table.slice(0, table.indexOf('}'))).toMatch(
      /max-height:\s*max\(320px, calc\(var\(--game-board-measure\) - 120px\)\);/
    );
  });

  // regression: light-cycles-you-badge-wraps
  test("a rail's chips share their row's height, a stacked chip's lines from its top", () => {
    const source = readFileSync(uiPath('game-player-rail/index.tsx'), 'utf8');
    const frame = source.slice(source.indexOf('const CHIP_FRAME ='));
    expect(frame.slice(0, frame.indexOf(';'))).toMatch(/\bflex-1'/);
    expect(source).toMatch(/class="box min-w-0 flex-1"\s*role=/);
    expect(
      rule(
        'game-player-rail/game-player-rail.module.css',
        '  .playerRail .chipFacts'
      )
    ).toMatch(/flex-wrap: wrap;[\s\S]*overflow: hidden;/);
  });

  // regression: setup-players-card-stretched
  // regression: setup-seat-cards-uneven
  test("a wide setup's preview card is no taller than its players, and seat rows stay level", () => {
    const css = readFileSync(
      uiPath('game-section/game-section.module.css'),
      'utf8'
    );
    const wide = css.slice(
      css.indexOf('@container game-section (min-width: 40rem)')
    );
    const media = wide.slice(wide.indexOf('.sectionMedia {'));
    expect(media.slice(0, media.indexOf('}'))).toMatch(
      /--game-board-preview-measure:\s*240px;/
    );
    expect(wide).toMatch(
      /\.sectionPair \{\s*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);/
    );
    expect(wide).toMatch(/\.sectionPair \.sectionFoot \{\s*margin-top: auto;/);
    expect(
      rule('game-ui.module.css', '.player[data-density="compact"] .playerTags')
    ).toMatch(/min-height:\s*var\(--ui-space-6\);/);
    const phone = rule(
      'game-section/game-section.module.css',
      '  .sectionPair .sectionMedia [data-preview="true"]'
    );
    expect(phone).toMatch(/flex:\s*0 0 auto;/);
    expect(phone).toMatch(/width:\s*auto;/);
  });

  // regression: matchmaking-columns-misaligned
  test("a split setup card's two halves start on one line", () => {
    const css = readFileSync(
      uiPath('game-setup-panel/game-setup-panel.module.css'),
      'utf8'
    );
    const wide = css.slice(
      css.lastIndexOf('@container game-column (min-width: 880px)')
    );
    const body = (head: string): string => {
      const start = wide.indexOf(`${head} {`);
      expect(start).toBeGreaterThan(-1);
      return wide.slice(start, wide.indexOf('}', start));
    };
    expect(body('section:has(> .setupSplit) > :first-child')).toMatch(
      /grid-row:\s*1;/
    );
    expect(body('section > .setupSplit')).toMatch(/display:\s*contents;/);
    expect(body('section > .setupSplit > .setupAside')).toMatch(
      /grid-row:\s*1 \/ span 2;/
    );
  });
});
