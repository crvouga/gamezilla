import { expect, test } from 'bun:test';
import { SvgFinish } from '@pkgs/ui-root-client-ts/create-icon';
import { render } from '@solidjs/testing-library';
import { resolve, rootVariables } from './css-resolution';
import { flatTheme, productionTheme } from './flat-theme';

function stops(): string[] {
  render(() => (
    <svg aria-hidden="true">
      <defs>
        <SvgFinish
          id="finish"
          tone="var(--ui-color-player1)"
          shape={{ kind: 'linear', x2: '1', y2: '0.25' }}
          stops={[
            { at: 0, role: 'lit', color: 'var(--ui-color-highlight)' },
            { at: 0.5, role: 'tone' },
            { at: 1, role: 'shade', color: 'var(--ui-color-bg)', opacity: 0.6 },
          ]}
        />
      </defs>
    </svg>
  ));
  return [...document.querySelectorAll('stop')].map(
    (stop) => stop.getAttribute('style') ?? ''
  );
}

test('a drawn finish departs from its tone by the theme lighting', () => {
  const found = stops();
  expect(found).toHaveLength(3);
  const lit = new Map([
    ...rootVariables(),
    ...productionTheme(),
    ['--ui-lighting-crown', '1'],
  ]);
  const flat = new Map([...rootVariables(), ...flatTheme()]);
  const weights = (theme: ReadonlyMap<string, string>) =>
    found.map((style) => resolve(style, theme));
  expect(weights(lit)[0]).toContain('calc(1 * 100%)');
  expect(weights(flat)[0]).toContain('calc(0 * 100%)');
  expect(weights(flat)[2]).toContain('stop-opacity: calc(0.6 * 0)');
});

test('a tone stop is the tone itself under every theme', () => {
  const [, tone] = stops();
  expect(tone).toContain('stop-color: var(--ui-color-player1)');
  expect(tone).not.toContain('color-mix');
});
