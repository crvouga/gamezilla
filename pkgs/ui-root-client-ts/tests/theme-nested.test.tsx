import { afterEach, expect, test } from 'bun:test';
import { setupI18n } from '@lingui/core';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import {
  ThemeProvider,
  useTheme,
  useThemePreference,
} from '@pkgs/ui-root-client-ts/theme-context';
import { ThemePreferenceRow } from '@pkgs/ui-root-client-ts/theme-controls';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import { renderTokensCss } from '@pkgs/ui-root-shared-ts/css-vars';
import {
  THEME_PREFERENCE_STORAGE_KEY,
  THEME_PREFERENCE_VALUE_ATTR,
} from '@pkgs/ui-root-shared-ts/document-palette';
import { cleanup, fireEvent, render, waitFor } from '@solidjs/testing-library';
import { flush } from 'solid-js';

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-theme');
});

function Probe() {
  const theme = useTheme();
  return (
    <output>
      {theme.colorScheme()} {theme.palette().background} {theme.layout().width}
    </output>
  );
}

test('nested providers can pin light mode without changing the outer dark root', () => {
  const view = render(() => (
    <ThemeProvider
      colorScheme="dark"
      fixedLayout={{ width: 1024, height: 768 }}
    >
      <Probe />
      <ThemeProvider
        colorScheme="light"
        transparent
        fixedLayout={{ width: 390, height: 844 }}
      >
        <Probe />
      </ThemeProvider>
    </ThemeProvider>
  ));
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expect(
    view.getByText(`dark ${COLOR_PALETTES.dark.background} 1024`)
  ).toBeDefined();
  const overlay = view.getByText(
    `light ${COLOR_PALETTES.light.background} 390`
  ).parentElement;
  expect(overlay?.getAttribute('data-theme')).toBe('light');
  expect(overlay?.classList.contains('bg-transparent')).toBe(true);
  expect(overlay?.classList.contains('bg-none')).toBe(true);
});

test('the token stylesheet provides dark, light and system light appearances', () => {
  const css = renderTokensCss();
  expect(css).toContain('color-scheme: dark;');
  expect(css).toContain('[data-theme="light"] {');
  expect(css).toContain('color-scheme: light;');
  expect(css).toContain('[data-theme="dark"] {');
  expect(css).toContain('@media (prefers-color-scheme: light)');
});

test('an independent overlay inherits the document theme and follows its changes', async () => {
  const overlay = render(() => (
    <ThemeProvider
      transparent
      manageDocumentTheme={false}
      fixedLayout={{ width: 1024, height: 768 }}
    >
      <Probe />
    </ThemeProvider>
  ));
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  for (const scheme of ['light', 'dark'] as const) {
    document.documentElement.setAttribute('data-theme', scheme);
    const output = await waitFor(() =>
      overlay.getByText(`${scheme} ${COLOR_PALETTES[scheme].background} 1024`)
    );
    expect(output.parentElement?.hasAttribute('data-theme')).toBe(false);
  }
});

test('ThemePreferenceRow switches appearance and persists through ambient Kv', async () => {
  const kv = new KvImplInMemory();
  const time = createHarnessClock();
  const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
  function SchemeReader() {
    const { colorScheme, preference } = useThemePreference();
    return (
      <output data-testid="scheme">
        {preference()}:{colorScheme()}
      </output>
    );
  }
  const view = render(() => (
    <I18nProvider i18n={i18n}>
      <ClockProvider clock={time.clock} timers={time.timers}>
        <KvProvider value={kv}>
          <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
            <ThemePreferenceRow />
            <SchemeReader />
          </ThemeProvider>
        </KvProvider>
      </ClockProvider>
    </I18nProvider>
  ));
  await Promise.resolve();
  flush();
  fireEvent.click(view.getByRole('radio', { name: 'Light' }));
  expect(view.getByTestId('scheme').textContent).toBe('light:light');
  expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  await Promise.resolve();
  const stored = await kv.get(asKeyword(THEME_PREFERENCE_STORAGE_KEY));
  expect(stored?.[asKeyword(THEME_PREFERENCE_VALUE_ATTR)]).toBe('light');
});
