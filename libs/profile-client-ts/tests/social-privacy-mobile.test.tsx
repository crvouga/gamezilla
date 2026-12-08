import { afterEach, expect, mock, test } from 'bun:test';
import { SocialPrivacyScreenView } from '@libs/profile-client-ts/social-privacy-screen';
import {
  DEFAULT_SOCIAL_PRIVACY,
  type SocialPrivacySettings,
} from '@libs/profile-shared-ts/social-types';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import type { AppRouter } from '@pkgs/ui-root-client-ts/app-router';
import { StaticAppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { TestViewportProvider } from '@pkgs/ui-root-client-ts/test-viewport';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';

afterEach(cleanup);

const PHONE = { width: 414, height: 714 };

const router: AppRouter = {
  push: () => undefined,
  replace: () => undefined,
  back: () => undefined,
  canGoBack: () => false,
};

const STILL = {
  clock: { now: () => Date.parse('2024-01-01T00:00:00.000Z') },
  timers: {
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    setInterval: () => 0,
    clearInterval: () => undefined,
  },
};

function mountSocialPrivacy(
  viewport = PHONE,
  onPatch: (partial: Partial<SocialPrivacySettings>) => void = () => undefined
): HTMLElement {
  const { container } = renderWithI18n(() => (
    <ClockProvider clock={STILL.clock} timers={STILL.timers}>
      <ThemeProvider fixedLayout={viewport}>
        <SurfaceStackProvider>
          <StaticAppRouterProvider router={router}>
            <TestViewportProvider value={viewport}>
              <SocialPrivacyScreenView
                settings={DEFAULT_SOCIAL_PRIVACY}
                savedNotice={false}
                onPatch={onPatch}
                onOpenAccountPrivacy={() => undefined}
              />
            </TestViewportProvider>
          </StaticAppRouterProvider>
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));

  return container;
}

test('toggle rows allow their text column to shrink so switches stay inside the phone viewport', () => {
  const onPatch = mock(() => undefined);
  mountSocialPrivacy(PHONE, onPatch);
  const toggles = [
    'Private account',
    'Discoverable in search',
    'Appear in friend recommendations',
  ];

  for (const label of toggles) {
    const control = screen.getByRole('switch', { name: label });
    const row = control.closest('[data-component="StackHorizontal"]');
    expect(row).not.toBeNull();
    const copy = row?.querySelector(
      ':scope > [data-component="StackVertical"]'
    );
    expect(copy).not.toBeNull();
    expect(
      copy?.classList.contains('flex-1') || copy?.classList.contains('shrink')
    ).toBe(true);
  }

  screen.getByRole('switch', { name: 'Private account' }).click();
  expect(onPatch).toHaveBeenCalledWith({ accountPrivate: true });
});

test('select rows stack vertically on mobile and turn horizontal on wider screens', () => {
  mountSocialPrivacy(PHONE);
  const selects = [
    'Profile details',
    'Location visibility',
    'Activity feed',
    'Friends list',
    'Match history',
    'Stats & leaderboards',
    'Live spaces & presence',
    'Friend requests',
    'Space invites',
  ];

  for (const label of selects) {
    const trigger = screen.getByRole('button', { name: label });
    const selectBox = trigger.closest('[data-component="Select"]');
    expect(selectBox).not.toBeNull();
    const row = selectBox?.parentElement;
    expect(row).not.toBeNull();
    expect(row?.classList.contains('flex-col')).toBe(true);
    expect(row?.classList.contains('sm:flex-row')).toBe(true);
    const copy = row?.querySelector(
      ':scope > [data-component="StackVertical"]'
    );
    expect(copy).not.toBeNull();
    expect(
      copy?.classList.contains('flex-1') || copy?.classList.contains('shrink')
    ).toBe(true);
  }
});
