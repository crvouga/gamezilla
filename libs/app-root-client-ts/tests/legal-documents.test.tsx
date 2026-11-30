/** @jsxImportSource @solidjs/web */
import { afterEach, expect, test } from 'bun:test';
import { LegalScreenView } from '@libs/app-root-client-ts/legal-screen-view';
import { PRIVACY_POLICY } from '@libs/app-root-client-ts/privacy-policy';
import { SHELL_ROUTE_TABLE } from '@libs/app-root-client-ts/route-table';
import { TERMS_OF_SERVICE } from '@libs/app-root-client-ts/terms-of-service';
import { cleanup, screen } from '@solidjs/testing-library';
import { renderChrome } from './render-chrome';

afterEach(cleanup);

test('privacy policy explains retention and links to the actual account controls', () => {
  renderChrome(() => (
    <LegalScreenView
      document="privacy"
      sections={PRIVACY_POLICY}
      contact="mailto:privacy@example.test"
    />
  ));
  expect(screen.getByRole('heading', { name: 'Privacy Policy' })).toBeTruthy();
  expect(
    screen.getByText(/within 30 days of confirmed account deletion/)
  ).toBeTruthy();
  expect(screen.getByText(/export is available for seven days/)).toBeTruthy();
  expect(
    screen.getByRole('link', { name: 'Open Account' }).getAttribute('href')
  ).toBe('/more/account');
  expect(
    screen.getByRole('link', { name: 'Terms of Service' }).getAttribute('href')
  ).toBe('/terms');
  expect(
    screen
      .getByRole('link', { name: 'privacy@example.test' })
      .getAttribute('href')
  ).toBe('mailto:privacy@example.test');
});

test('terms distinguish cancellation and account deletion and preserve consumer rights', () => {
  renderChrome(() => (
    <LegalScreenView
      document="terms"
      sections={TERMS_OF_SERVICE}
      contact="https://example.test/contact"
    />
  ));
  expect(
    screen.getByRole('heading', { name: 'Terms of Service' })
  ).toBeTruthy();
  expect(screen.getByText(/Cancellation stops future renewals/)).toBeTruthy();
  expect(
    screen.getByText(/mandatory cancellation, withdrawal, refund/)
  ).toBeTruthy();
  expect(
    screen.getByRole('link', { name: 'Privacy Policy' }).getAttribute('href')
  ).toBe('/privacy');
  expect(
    screen
      .getByRole('link', { name: 'https://example.test/contact' })
      .getAttribute('href')
  ).toBe('https://example.test/contact');
  expect(screen.getByText('Effective November 30, 2026')).toBeTruthy();
});

test('both public document addresses are registered in the shell', () => {
  for (const path of ['/privacy', '/terms']) {
    expect(
      SHELL_ROUTE_TABLE.find((route) => route.path === path)?.component
    ).toBeFunction();
  }
});
