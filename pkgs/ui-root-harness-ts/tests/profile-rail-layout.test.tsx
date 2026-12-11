import { afterEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ProfileScreenLayout } from '@pkgs/ui-root-client-ts/profile-screen-layout';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup } from '@solidjs/testing-library';

afterEach(cleanup);

const LAYOUTS_CSS = join(
  import.meta.dirname,
  '../../ui-root-client-ts/src/screen-layouts.module.css'
);

function rule(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no rule ${selector}`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
}

function renderProfile(withRail: boolean): HTMLElement {
  const { container } = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 1440, height: 900 }}>
      <ProfileScreenLayout
        screenId="profile-rail"
        breadcrumbs={[{ name: 'Profile' }]}
        avatar={<span>face</span>}
        identity={<span>@avery</span>}
        identityActions={<button type="button">Edit profile</button>}
        rail={withRail ? <span>Settings</span> : undefined}
      >
        <span>Playing now</span>
      </ProfileScreenLayout>
    </ThemeProvider>
  ));
  return container;
}

function ruleIn(css: string, query: string, selector: string): string {
  const block = css.indexOf(`@container ${query} {`);
  if (block < 0) throw new Error(`no query ${query}`);
  return rule(css.slice(block), selector);
}

const DESKTOP = '(min-width: 56rem)';
const HERO =
  '.profile[data-identity-banner="true"] > .profileAside > .identity';
const ACTIONS = `${HERO.replaceAll(' > ', '\n  > ')}\n  > .identityActions`;
const IDENTITY_TEXT = `${HERO.replaceAll(' > ', '\n  > ')}\n  > .identityText`;

// regression: profile-desktop-ragged-columns
// regression: profile-desktop-l-shaped-gap
test('a desktop profile with a rail is an identity card over a flexible main column and a rail wide enough for one-line captions', () => {
  const css = readFileSync(LAYOUTS_CSS, 'utf8');
  const grid = ruleIn(css, DESKTOP, '  .profile[data-rail="true"]');
  expect(grid).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) 23rem;/);
  expect(grid).toMatch(/align-items:\s*start;/);
  expect(
    ruleIn(css, DESKTOP, '  .profile[data-rail="true"] > .profileAside')
  ).toMatch(/grid-column:\s*1 \/ -1;/);
});

// regression: profile-header-band-mostly-empty
test('the identity is one framed card with a banner, on every size, and a row of picture, words and actions where it is wide enough', () => {
  const css = readFileSync(LAYOUTS_CSS, 'utf8');
  const card = rule(css, HERO);
  expect(card).toMatch(/border:\s*1px solid var\(--ui-color-border\);/);
  expect(card).toMatch(/border-radius:\s*var\(--ui-radius-card\);/);
  expect(card).toMatch(/overflow:\s*hidden;/);
  expect(rule(css, `${HERO}::before`)).toMatch(
    /background:\s*var\(--ui-color-banner-accent\);/
  );
  const wide = ruleIn(css, DESKTOP, `  ${HERO}`);
  expect(wide).toMatch(/grid-template-columns:\s*auto minmax\(0, 1fr\) auto;/);
});

test('a 700px profile keeps its actions below the identity and lets long names wrap', () => {
  const css = readFileSync(LAYOUTS_CSS, 'utf8');
  const belowDesktop = css.slice(0, css.indexOf(`@container ${DESKTOP} {`));
  expect(
    belowDesktop.match(/grid-template-columns:\s*auto minmax\(0, 1fr\) auto;/g)
  ).toBeNull();
  expect(rule(belowDesktop, ACTIONS)).toMatch(/grid-column:\s*1 \/ -1;/);
  expect(rule(belowDesktop, IDENTITY_TEXT)).toMatch(
    /overflow-wrap:\s*anywhere;/
  );
});

test('a profile with a rail draws its identity apart from the picture and the rail after the main sections', () => {
  const container = renderProfile(true);
  const frame = container.querySelector('[data-rail]');
  expect(frame?.getAttribute('data-rail')).toBe('true');
  expect(frame?.getAttribute('data-split')).toBe('false');
  const text = frame?.textContent ?? '';
  expect(text.indexOf('face')).toBeLessThan(text.indexOf('@avery'));
  expect(text.indexOf('Playing now')).toBeLessThan(text.indexOf('Settings'));
});

test('a profile without a rail keeps the identity card beside its sections', () => {
  const container = renderProfile(false);
  const frame = container.querySelector('[data-rail]');
  expect(frame?.getAttribute('data-rail')).toBe('false');
  expect(frame?.getAttribute('data-split')).toBe('true');
});

// regression: profile-identity-card-narrower-than-columns
test('on desktop the identity spans the columns under it', () => {
  const css = readFileSync(LAYOUTS_CSS, 'utf8');
  const aside = ruleIn(
    css,
    DESKTOP,
    '  .profile[data-rail="true"] > .profileAside'
  );
  expect(aside).toMatch(/grid-column:\s*1 \/ -1;/);
  expect(rule(css, HERO)).not.toContain('fit-content');
});
