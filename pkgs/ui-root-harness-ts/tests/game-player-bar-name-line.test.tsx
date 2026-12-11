import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GamePlayerBar } from '@pkgs/game-ui-client-ts/game-player-bar';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { screen } from '@solidjs/testing-library';
import { renderUi } from './render';

const LINE_CSS = readFileSync(
  join(
    import.meta.dirname,
    '../../game-ui-client-ts/src/game-player-bar/game-player-bar.module.css'
  ),
  'utf8'
);

function rule(css: string, selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`no rule ${selector}`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
}

test('a long name beside the turn and an inline tag keeps one line and a floor of width', () => {
  const name = 'XenaciousPuffin162';
  expect(rule(LINE_CSS, '.name')).toContain('min-width: 3ch');
  expect(rule(LINE_CSS, '.name,\n.name *')).toContain('white-space: nowrap');
  expect(rule(LINE_CSS, '.who')).toContain('row nowrap');
  expect(rule(LINE_CSS, '.line')).toContain(
    'minmax(0, max-content) minmax(auto, 1fr) minmax(0, max-content)'
  );
  renderUi(
    () => (
      <GamePlayerBar
        name={<span>{name}</span>}
        plainName={name}
        tags={<Badge intent="neutral" label="You play White" />}
        tagsPlacement="inline"
        active
        turnLabel="Your move"
      />
    ),
    { width: 390, height: 844 }
  );
  const shown = screen.getByTitle(name);
  expect(shown.textContent).toBe(name);
  const who = shown.parentElement;
  expect(who?.textContent).toBe(name);
  const tag = who?.nextElementSibling;
  expect(tag?.textContent).toBe('You play White');
  expect(tag?.nextElementSibling?.textContent).toBe('Your move');
});

test("a 'line' seat keeps its tag on the name's line at every width", () => {
  const keep = rule(LINE_CSS, '.line.keep');
  expect(keep).toContain('height: var(--ui-space-6)');
  expect(keep).toContain('overflow: hidden');
  expect(rule(LINE_CSS, '.line.keep > .tags')).toContain('display: contents');
  renderUi(
    () => (
      <GamePlayerBar
        name={<span>alice</span>}
        plainName="alice"
        tags={<Badge intent="neutral" label="You play Red" />}
        tagsPlacement="line"
        active
      />
    ),
    { width: 390, height: 844 }
  );
  const who = screen.getByTitle('alice').parentElement;
  const line = who?.parentElement;
  expect(line?.className).toContain('keep');
  expect(who?.nextElementSibling?.textContent).toBe('You play Red');
});

test("a 'line' seat gives its name the room first: the turn's words follow the name and give way", () => {
  const keep = rule(LINE_CSS, '.line.keep');
  expect(keep).toContain('flex-wrap: wrap');
  renderUi(
    () => (
      <GamePlayerBar
        name={<span>alice</span>}
        plainName="alice"
        swatch={{ color: 'disc-one', mark: '●' }}
        swatchLabel="Red"
        tagsPlacement="line"
        active
        turnLabel="To move"
      />
    ),
    { width: 390, height: 844 }
  );
  const who = screen.getByTitle('alice').parentElement;
  expect(who?.textContent).toBe('●alice');
  const turn = who?.nextElementSibling;
  expect(turn?.getAttribute('data-component')).toBe('GamePlayerTurn');
  expect(turn?.textContent).toBe('To move');
  expect(who?.parentElement?.className).toContain('keep');
});

test("a seat's own mark sits after the name on its line, before the tags", () => {
  const name = 'alice';
  renderUi(
    () => (
      <GamePlayerBar
        name={<span>{name}</span>}
        plainName={name}
        nameTag={<Badge intent="info" tone="solid" label="You" />}
        tags={<Badge intent="warning" label="Offline" />}
        tagsPlacement="line"
      />
    ),
    { width: 390, height: 844 }
  );
  const who = screen.getByTitle(name).parentElement;
  expect(who?.textContent).toBe(`${name}You`);
  expect(who?.nextElementSibling?.textContent).toBe('Offline');
});
