import { afterEach, expect, test } from 'bun:test';
import { EmptyMatchActivity } from '@libs/game-matchmaking-client-ts/profile-match-activity.example';
import { EmptyMatchLeaderboard } from '@libs/game-matchmaking-client-ts/profile-match-leaderboard.example';
import { ModerationProvider } from '@libs/moderation-client-ts/moderation-context';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { markWritten } from '@libs/moderation-shared-ts/user-written';
import { ProfileScreenView } from '@libs/profile-client-ts/profile-screen-view';
import {
  STORY_IDENTITY,
  StoryFriendsActions,
  StoryFriendsCount,
  StoryFriendsPlaying,
  StoryFriendsStats,
} from '@libs/profile-client-ts/profile-story.example';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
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

const PHONE = { width: 390, height: 844 };

test('a first visit keeps profile actions above the match record and adds no actions section', () => {
  // regression: profile-actions-displace-match-record
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={PHONE}>
        <SurfaceStackProvider>
          <StaticAppRouterProvider router={router}>
            <TestViewportProvider value={PHONE}>
              <ModerationProvider rules={shippedModerationRules()}>
                <ProfileScreenView
                  status="ready"
                  identity={{
                    ...STORY_IDENTITY,
                    username: markWritten('username', 'crvouga'),
                  }}
                  standInName={null}
                  usernameChange={null}
                  friendsStats={<StoryFriendsStats count={0} />}
                  friendsCount={<StoryFriendsCount count={0} />}
                  friendsActions={<StoryFriendsActions />}
                  friendsPlaying={<StoryFriendsPlaying />}
                  matchActivity={<EmptyMatchActivity />}
                  leaderboard={<EmptyMatchLeaderboard />}
                  onChangeAvatar={() => undefined}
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
  const edit = screen.getByRole('button', { name: 'Edit profile' });
  const avatar = screen.getByRole('button', { name: 'Change avatar' });
  const stats = screen.getByRole('heading', { name: 'Match stats' });
  expect(screen.queryByRole('heading', { name: 'Quick actions' })).toBeNull();
  const before = Node.DOCUMENT_POSITION_FOLLOWING;
  expect(edit.compareDocumentPosition(stats) & before).toBe(before);
  expect(avatar.compareDocumentPosition(stats) & before).toBe(before);
});
