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
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';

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

test('renders activity as a day-grouped timeline instead of stacked post cards', () => {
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
            ownerId="alice"
            isOwnProfile={false}
            loading={false}
            restricted={false}
            items={sameDayItems}
            isPosting={false}
            onToggleReaction={() => undefined}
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
  expect(entries.length).toBe(3);
  expect(
    groups[0]?.querySelectorAll('[data-component="TimelineEntry"]').length
  ).toBe(2);
  expect(
    groups[1]?.querySelectorAll('[data-component="TimelineEntry"]').length
  ).toBe(1);
  expect(container.querySelectorAll('[data-component="Card"]').length).toBe(0);
  expect(screen.queryByRole('button', { name: 'GG' })).toBeNull();
});

test('shows active reactions inline and opens the reaction picker on demand', () => {
  const toggled: Array<{
    readonly targetKey: string;
    readonly ownerId: string;
    readonly emoji: string;
  }> = [];
  const items: readonly ActivityFeedItem[] = [
    makeItem({
      id: 'post:1',
      kind: 'post',
      postKind: 'status',
      createdAt: '2026-12-08T19:00:00.000Z',
      body: 'Up for a quick match!',
      reactions: [{ emoji: 'heart', count: 2 }],
      myReaction: 'heart',
    }),
    makeItem({
      id: 'lesson:1',
      kind: 'lesson',
      createdAt: '2026-12-08T18:30:00.000Z',
      gameId: 'board-tactics',
      body: 'fork-two-pieces',
    }),
  ];

  const { container } = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 1280, height: 800 }}>
      <SurfaceStackProvider>
        <StaticAppRouterProvider router={router}>
          <SocialActivityFeedView
            ownerId="alice"
            isOwnProfile={false}
            loading={false}
            restricted={false}
            items={items}
            isPosting={false}
            onToggleReaction={(targetKey, ownerId, emoji) => {
              toggled.push({ targetKey, ownerId, emoji });
            }}
          />
        </StaticAppRouterProvider>
      </SurfaceStackProvider>
    </ThemeProvider>
  ));

  const postEntry = container.querySelector(
    '[data-component="TimelineEntry"][data-emphasized="true"]'
  );
  expect(postEntry).not.toBeNull();
  const existingReaction = screen.getByRole('button', { name: '❤️ 2' });
  fireEvent.click(existingReaction);
  expect(toggled).toEqual([
    { targetKey: 'post:1', ownerId: 'alice', emoji: 'heart' },
  ]);

  expect(screen.queryByRole('button', { name: '🔥' })).toBeNull();
  fireEvent.click(screen.getByTestId('activity-react-lesson:1'));
  fireEvent.click(screen.getByRole('button', { name: '🔥' }));
  expect(toggled).toEqual([
    { targetKey: 'post:1', ownerId: 'alice', emoji: 'heart' },
    { targetKey: 'lesson:1', ownerId: 'alice', emoji: 'fire' },
  ]);
});
