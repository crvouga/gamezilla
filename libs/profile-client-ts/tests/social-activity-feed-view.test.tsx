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
    createdAt: '2026-10-07T18:00:00.000Z',
    spaceId: 'sp-1',
    spaceTitle: 'Bob Club',
  }),
  makeItem({
    id: 'publication:pub-1',
    kind: 'publication',
    createdAt: '2026-10-05T18:00:00.000Z',
    gameId: 'box-pusher',
    body: 'My Box Trap',
  }),
  makeItem({
    id: 'puzzle:comp-1',
    kind: 'puzzle',
    createdAt: '2026-10-03T18:00:00.000Z',
    gameId: 'box-pusher',
    body: 'Warehouse One',
  }),
  makeItem({
    id: 'puzzle:cp-1',
    kind: 'puzzle',
    createdAt: '2026-10-03T19:00:00.000Z',
    gameId: 'board-tactics',
  }),
  makeItem({
    id: 'lesson:l-1',
    kind: 'lesson',
    createdAt: '2026-10-02T18:00:00.000Z',
    gameId: 'board-tactics',
    body: 'develop-a-knight',
  }),
  makeItem({
    id: 'joined:alice',
    kind: 'joined',
    createdAt: '2026-09-01T18:00:00.000Z',
  }),
];

test('renders join, lesson, puzzle, publication, and joined space activity items', () => {
  renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 414, height: 714 }}>
      <SurfaceStackProvider>
        <StaticAppRouterProvider router={router}>
          <SocialActivityFeedView
            isOwnProfile={true}
            loading={false}
            restricted={false}
            items={SAMPLE_ITEMS}
            isPosting={false}
          />
        </StaticAppRouterProvider>
      </SurfaceStackProvider>
    </ThemeProvider>
  ));

  expect(screen.getByText('Joined a space')).toBeDefined();
  expect(screen.getByText('Bob Club')).toBeDefined();
  expect(screen.getByText('Published a puzzle')).toBeDefined();
  expect(screen.getByText('Box pusher · My Box Trap')).toBeDefined();
  expect(screen.getAllByText('Solved a puzzle').length).toBe(2);
  expect(screen.getByText('Box pusher · Warehouse One')).toBeDefined();
  expect(screen.getByText('Board tactics')).toBeDefined();
  expect(screen.getByText('Completed a lesson')).toBeDefined();
  expect(screen.getByText('Board tactics · Develop a knight')).toBeDefined();
  expect(screen.getByText('Joined the community')).toBeDefined();
});

test('renders activity as a day-grouped timeline that folds same-game activity', () => {
  const sameDayItems: readonly ActivityFeedItem[] = [
    makeItem({
      id: 'lesson:1',
      kind: 'lesson',
      createdAt: '2026-12-08T19:05:00.000Z',
      gameId: 'board-tactics',
      body: 'castle-your-king',
    }),
    makeItem({
      id: 'lesson:2',
      kind: 'lesson',
      createdAt: '2026-12-08T19:00:00.000Z',
      gameId: 'board-tactics',
      body: 'open-a-diagonal',
    }),
    makeItem({
      id: 'puzzle:1',
      kind: 'puzzle',
      createdAt: '2026-12-05T19:00:00.000Z',
      gameId: 'path-link',
      body: 'Garden plots 6',
    }),
  ];

  const { container } = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 1280, height: 800 }}>
      <SurfaceStackProvider>
        <StaticAppRouterProvider router={router}>
          <SocialActivityFeedView
            isOwnProfile={false}
            loading={false}
            restricted={false}
            items={sameDayItems}
            isPosting={false}
          />
        </StaticAppRouterProvider>
      </SurfaceStackProvider>
    </ThemeProvider>
  ));

  const timeline = container.querySelector('[data-component="Timeline"]');
  expect(timeline).not.toBeNull();
  const groups = container.querySelectorAll('[data-component="TimelineGroup"]');
  expect(groups.length).toBe(2);
  const entries = container.querySelectorAll(
    '[data-component="TimelineEntry"]'
  );
  expect(entries.length).toBe(2);
  expect(
    groups[0]?.querySelectorAll('[data-component="TimelineEntry"]').length
  ).toBe(1);
  expect(screen.getByText('Completed 2 lessons')).toBeDefined();
  expect(
    screen.getByText('Board tactics · Castle your king, Open a diagonal')
  ).toBeDefined();
  expect(
    groups[1]?.querySelectorAll('[data-component="TimelineEntry"]').length
  ).toBe(1);
  expect(container.querySelectorAll('[data-component="Card"]').length).toBe(0);
  expect(screen.queryByRole('button', { name: 'GG' })).toBeNull();
});

const NOISY_HISTORY: readonly ActivityFeedItem[] = [
  makeItem({
    id: 'post:1',
    kind: 'post',
    postKind: 'status',
    createdAt: '2026-12-09T05:59:00.000Z',
    body: 'Up for a quick match!',
    canDelete: true,
    reactions: [{ emoji: 'heart', count: 2 }],
    myReaction: 'heart',
  }),
  ...['Ribbons 3', 'Ribbons 2', 'Ribbons 1'].map((title, index) =>
    makeItem({
      id: `puzzle:${String(index)}`,
      kind: 'puzzle',
      createdAt: `2026-12-09T05:5${String(7 - index)}:00.000Z`,
      gameId: 'numberlink',
      body: title,
      reactions: [{ emoji: 'fire', count: 1 }],
    })
  ),
  makeItem({
    id: 'friendship:bob',
    kind: 'friendship',
    createdAt: '2026-12-09T05:50:00.000Z',
    relatedUserId: 'bob',
    relatedUsername: 'bob',
  }),
  makeItem({
    id: 'friendship:cleo',
    kind: 'friendship',
    createdAt: '2026-12-09T05:40:00.000Z',
    relatedUserId: 'cleo',
    relatedUsername: 'cleo',
  }),
];

// regression: profile-activity-history-noisy
test('groups same-day activity into neutral lines with game art and friend avatars and no reactions', () => {
  const drawn: string[] = [];

  const { container } = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 1280, height: 800 }}>
      <SurfaceStackProvider>
        <StaticAppRouterProvider router={router}>
          <SocialActivityFeedView
            isOwnProfile={true}
            loading={false}
            restricted={false}
            items={NOISY_HISTORY}
            isPosting={false}
            onDeletePost={() => undefined}
            art={{
              game: (gameId) => {
                drawn.push(`game:${gameId}`);
                return <span data-testid={`art-game-${gameId}`} />;
              },
              user: (userId) => {
                drawn.push(`user:${userId}`);
                return <span data-testid={`art-user-${userId}`} />;
              },
            }}
          />
        </StaticAppRouterProvider>
      </SurfaceStackProvider>
    </ThemeProvider>
  ));

  const entries = container.querySelectorAll(
    '[data-component="TimelineEntry"]'
  );
  expect(entries.length).toBe(3);
  for (const entry of entries) {
    expect(entry.getAttribute('data-tone')).toBe('neutral');
  }
  expect(container.querySelectorAll('[data-component="Badge"]').length).toBe(0);

  expect(screen.getByText('Solved 3 puzzles')).toBeDefined();
  expect(
    screen.getByText('Numberlink · Ribbons 3, Ribbons 2, Ribbons 1')
  ).toBeDefined();
  expect(screen.getByText('Made 2 new friends')).toBeDefined();
  expect(screen.getByRole('link', { name: 'bob' })).toBeDefined();
  expect(screen.getByRole('link', { name: 'cleo' })).toBeDefined();
  expect(screen.getByTestId('art-game-numberlink')).toBeDefined();
  expect(screen.getByTestId('art-user-bob')).toBeDefined();
  expect(drawn).toEqual(['game:numberlink', 'user:bob']);

  expect(screen.queryByText(/❤️|🔥/u)).toBeNull();
  expect(screen.queryByRole('button', { name: 'React' })).toBeNull();
  expect(
    container.querySelector('[data-testid^="activity-react-"]')
  ).toBeNull();
  expect(screen.getByRole('button', { name: 'Delete' })).toBeDefined();
});
