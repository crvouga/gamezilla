import { afterEach, expect, test } from 'bun:test';
import { SocialActivityFeedView } from '@libs/profile-client-ts/social-activity-feed-view';
import type { ActivityFeedItem } from '@libs/profile-shared-ts/social-result-queries';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import {
  type AppRouter,
  StaticAppRouterProvider,
} from '@pkgs/ui-root-client-ts/app-router';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';

afterEach(cleanup);

const router: AppRouter = {
  push: () => undefined,
  replace: () => undefined,
  back: () => undefined,
  canGoBack: () => false,
};

function makeItem(
  partial: Partial<ActivityFeedItem> &
    Pick<ActivityFeedItem, 'id' | 'kind' | 'createdAt'>
): ActivityFeedItem {
  return {
    targetKey: partial.id,
    postKind: null,
    body: null,
    gameId: null,
    matchResult: null,
    relatedUserId: null,
    relatedUsername: null,
    spaceId: null,
    spaceTitle: null,
    canDelete: false,
    reactions: [],
    myReaction: null,
    ...partial,
  };
}

const SAMPLE_ITEMS: readonly ActivityFeedItem[] = [
  makeItem({
    id: 'space_joined:sp-1',
    kind: 'space_joined',
    createdAt: '2026-10-07T00:00:00.000Z',
    spaceId: 'sp-1',
    spaceTitle: 'Bob Club',
  }),
  makeItem({
    id: 'publication:pub-1',
    kind: 'publication',
    createdAt: '2026-10-05T00:00:00.000Z',
    gameId: 'box-pusher',
    body: 'My Box Trap',
  }),
  makeItem({
    id: 'puzzle:comp-1',
    kind: 'puzzle',
    createdAt: '2026-10-03T00:00:00.000Z',
    gameId: 'box-pusher',
    body: 'Warehouse One',
  }),
  makeItem({
    id: 'puzzle:cp-1',
    kind: 'puzzle',
    createdAt: '2026-10-03T01:00:00.000Z',
    gameId: 'board-tactics',
  }),
  makeItem({
    id: 'lesson:l-1',
    kind: 'lesson',
    createdAt: '2026-10-02T00:00:00.000Z',
    gameId: 'board-tactics',
    body: 'develop-a-knight',
  }),
  makeItem({
    id: 'joined:alice',
    kind: 'joined',
    createdAt: '2026-09-01T00:00:00.000Z',
  }),
];

test('renders join, lesson, puzzle, publication, and joined space activity items', () => {
  renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 414, height: 714 }}>
      <SurfaceStackProvider>
        <StaticAppRouterProvider router={router}>
          <SocialActivityFeedView
            ownerId="alice"
            isOwnProfile={true}
            loading={false}
            restricted={false}
            items={SAMPLE_ITEMS}
            isPosting={false}
            onToggleReaction={() => undefined}
          />
        </StaticAppRouterProvider>
      </SurfaceStackProvider>
    </ThemeProvider>
  ));

  expect(screen.getByText('Joined a space')).toBeDefined();
  expect(screen.getByText('Bob Club')).toBeDefined();
  expect(screen.getByText('Published a puzzle')).toBeDefined();
  expect(
    screen.getByText('Published My Box Trap in Box pusher.')
  ).toBeDefined();
  expect(screen.getByText('Solved Warehouse One in Box pusher.')).toBeDefined();
  expect(screen.getByText('Solved a Board tactics puzzle.')).toBeDefined();
  expect(screen.getByText('Lesson completed')).toBeDefined();
  expect(
    screen.getByText('Completed the Develop a knight lesson in Board tactics.')
  ).toBeDefined();
  expect(screen.getByText('Joined')).toBeDefined();
  expect(screen.getByText('Joined the community.')).toBeDefined();
});
