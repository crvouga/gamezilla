import { afterEach, expect, mock, test } from 'bun:test';
import { ModerationProvider } from '@libs/moderation-client-ts/moderation-context';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import {
  markWritten,
  writtenText,
} from '@libs/moderation-shared-ts/user-written';
import { ProfileScreenView } from '@libs/profile-client-ts/profile-screen-view';
import { STORY_IDENTITY } from '@libs/profile-client-ts/profile-story.example';
import { SocialProfileTabs } from '@libs/profile-client-ts/social-profile-tabs-view';
import type { UserProfileViewResult } from '@libs/profile-shared-ts/social-result-queries';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import type { AppRouter } from '@pkgs/ui-root-client-ts/app-router';
import { StaticAppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { TestViewportProvider } from '@pkgs/ui-root-client-ts/test-viewport';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';

afterEach(cleanup);

const router: AppRouter = {
  push: () => undefined,
  replace: () => undefined,
  back: () => undefined,
  canGoBack: () => false,
};

const PHONE = { width: 414, height: 714 };
const SOCIAL_NAME = 'DeterminedSparrow2026';
const SOCIAL_VIEW: UserProfileViewResult = {
  userId: STORY_IDENTITY.profileId,
  username: writtenText('username', SOCIAL_NAME),
  locationLabel: null,
  playStyle: null,
  joinedAt: null,
  friendsCount: 0,
  mutualFriendsCount: 0,
  matchesCount: 0,
  winsCount: 0,
  distanceKm: null,
  isPrivateAccount: false,
  canViewProfile: true,
  canViewActivity: true,
  canViewFriends: true,
  canViewMatches: true,
  canViewStats: true,
  canViewPresence: true,
  canSendFriendRequest: false,
  canInviteToSpace: false,
};
const DESKTOP = { width: 1280, height: 900 };

const STILL = {
  clock: { now: () => Date.parse('2024-01-01T00:00:00.000Z') },
  timers: {
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    setInterval: () => 0,
    clearInterval: () => undefined,
  },
};

function mountProfile(
  friends: boolean,
  onChangeAvatar = () => {},
  viewport = PHONE,
  social?: { readonly onOpenFriends?: () => void }
): HTMLElement {
  const { container } = renderWithI18n(() => (
    <ClockProvider clock={STILL.clock} timers={STILL.timers}>
      <ThemeProvider fixedLayout={viewport}>
        <SurfaceStackProvider>
          <StaticAppRouterProvider router={router}>
            <TestViewportProvider value={viewport}>
              <ModerationProvider rules={shippedModerationRules()}>
                <ProfileScreenView
                  status="ready"
                  identity={
                    social === undefined
                      ? STORY_IDENTITY
                      : {
                          ...STORY_IDENTITY,
                          username: markWritten('username', SOCIAL_NAME),
                        }
                  }
                  standInName={null}
                  usernameChange={null}
                  friendsCount={
                    friends ? (
                      <span data-testid={Handles.profileFriendsCount}>11</span>
                    ) : undefined
                  }
                  profileView={social === undefined ? null : SOCIAL_VIEW}
                  tabsContent={
                    social !== undefined ? (
                      <SocialProfileTabs
                        userId={STORY_IDENTITY.profileId}
                        isOwnProfile
                        activeTab="stats"
                        onTabChange={() => undefined}
                        profileView={SOCIAL_VIEW}
                      />
                    ) : undefined
                  }
                  onOpenFriends={social?.onOpenFriends}
                  onOpenPrivacy={() => undefined}
                  onShareProfile={() => undefined}
                  onChangeAvatar={onChangeAvatar}
                  onEditProfile={() => undefined}
                  onOpenSettings={() => undefined}
                  onChooseUsername={() => undefined}
                  onRetry={() => undefined}
                />
              </ModerationProvider>
            </TestViewportProvider>
          </StaticAppRouterProvider>
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  return container;
}

// regression: profile-quick-actions-space-navigation
test('profile quick actions open the avatar editor and omit space browsing', () => {
  const changeAvatar = mock(() => {});
  mountProfile(true, changeAvatar);
  expect(screen.queryByRole('button', { name: 'Browse spaces' })).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Quick actions' })).toBeNull();
  screen.getByRole('button', { name: 'Change avatar' }).click();
  expect(changeAvatar).toHaveBeenCalledTimes(1);
});

// regression: profile-identity-holds-no-facts
test('the identity shows how many friends and when they joined', () => {
  mountProfile(true);
  const facts = screen.getByTestId(Handles.profileFacts);
  expect(facts.textContent).toContain('Friends');
  expect(facts.contains(screen.getByTestId(Handles.profileFriendsCount))).toBe(
    true
  );
  expect(facts.textContent).toContain('Joined');
  expect(facts.textContent).toContain('November 2023');
});

test('without a friends sub only the facts it knows: when they joined', () => {
  mountProfile(false);
  const facts = screen.getByTestId(Handles.profileFacts);
  expect(facts.textContent).not.toContain('Friends');
  expect(facts.textContent).toContain('Joined');
});

// regression: profile-phone-avatar-echoes-header
test('on a phone the picture stands over the banner, beside the name', () => {
  const container = mountProfile(true);
  const avatar = container.querySelector<HTMLElement>(
    '[data-component="ProfileIdentity"] [data-component="Avatar"]'
  );
  expect(avatar).not.toBeNull();
  expect(avatar?.style.width).toBe('96px');
});

test('on a desktop the picture is large, overlapping the identity banner', () => {
  const container = mountProfile(true, () => {}, DESKTOP);
  const avatar = container.querySelector<HTMLElement>(
    '[data-component="ProfileIdentity"] [data-component="Avatar"]'
  );
  expect(avatar?.style.width).toBe('96px');
});

// regression: profile-joined-date-outweighs-name
test('the joined date is a quiet caption, not a stat beside the friends count', () => {
  mountProfile(true);
  const facts = screen.getByTestId(Handles.profileFacts);
  const strip = facts.querySelector('[data-component="MetricStrip"]');
  expect(strip?.textContent ?? '').not.toContain('November 2023');
  expect(facts.textContent).toContain('Joined November 2023');
});

// regression: profile-change-avatar-button-cut-off
test('the picture itself is the change-avatar control, with no separate button to clip', () => {
  mountProfile(true);
  const changes = screen.getAllByRole('button', { name: 'Change avatar' });
  expect(changes).toHaveLength(1);
  expect(changes[0]?.querySelector('[data-component="Avatar"]')).not.toBeNull();
  expect(changes[0]?.textContent).toBe('');
});

test('the mobile profile action row fills its available width and wraps', () => {
  mountProfile(true, undefined, PHONE, {});
  const share = screen.getByRole('button', { name: 'Share' });
  const row = share.closest('[data-component="StackHorizontal"]');
  expect(row?.classList.contains('w-full')).toBe(true);
  expect(row?.classList.contains('flex-wrap')).toBe(true);
  expect(row?.contains(screen.getByRole('button', { name: 'Privacy' }))).toBe(
    true
  );
  expect(
    row?.contains(screen.getByRole('button', { name: 'Edit profile' }))
  ).toBe(true);
});

test('the mobile tabbed profile omits the redundant destinations below the tabs', () => {
  mountProfile(true, undefined, PHONE, {});
  expect(
    screen.getByRole('tablist', { name: 'Profile sections' })
  ).toBeDefined();
  expect(
    screen.queryByRole('heading', { name: 'People and settings' }) === null
  ).toBe(true);
});

test('the social profile presents the friends count once above the tabs', () => {
  const openFriends = mock(() => {});
  mountProfile(true, undefined, PHONE, { onOpenFriends: openFriends });
  const friends = screen.getByTestId(Handles.profileFriendsStats);
  expect(
    friends.contains(screen.getByTestId(Handles.profileFriendsCount))
  ).toBe(true);
  expect(screen.getAllByText('Friends', { selector: 'p' })).toHaveLength(1);
  friends.click();
  expect(openFriends).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('tab', { name: 'Friends' })).toBeDefined();
  expect(screen.getByRole('tab', { name: 'Matches' })).toBeDefined();
});

test('the mobile profile can wrap a long username', () => {
  mountProfile(true, undefined, PHONE, {});
  const name = screen.getByTestId(Handles.profileDisplayUsername);
  expect(name.textContent).toBe('@DeterminedSparrow2026');
  expect(name.classList.contains('truncate')).toBe(false);
});

function nameRowOf(username: string | null): string {
  const { container } = renderWithI18n(() => (
    <ThemeProvider fixedLayout={PHONE}>
      <StaticAppRouterProvider router={router}>
        <ModerationProvider rules={shippedModerationRules()}>
          <ProfileScreenView
            status="ready"
            identity={{
              ...STORY_IDENTITY,
              username:
                username === null ? null : markWritten('username', username),
            }}
            standInName={null}
            usernameChange={null}
            onChangeAvatar={() => undefined}
            onEditProfile={() => undefined}
            onOpenSettings={() => undefined}
            onChooseUsername={() => undefined}
            onRetry={() => undefined}
          />
        </ModerationProvider>
      </StaticAppRouterProvider>
    </ThemeProvider>
  ));
  const name = container.querySelector(
    `[data-testid="${Handles.profileDisplayUsername}"]`
  );
  const row = name?.closest('.min-h-ui-control-md')?.className ?? '';
  cleanup();
  return row;
}

test('the name row is one height before and after a long name arrives', () => {
  // regression: profile-long-username-shifts-layout
  const unread = nameRowOf(null);
  expect(unread).toContain('min-h-ui-control-md');
  expect(nameRowOf('DeterminedSparrow2026')).toBe(unread);
  expect(nameRowOf('Sparrow')).toBe(unread);
});
