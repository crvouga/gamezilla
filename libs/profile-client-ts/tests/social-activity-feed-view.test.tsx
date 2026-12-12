import { afterEach, expect, test } from 'bun:test';
import { ModerationProvider } from '@libs/moderation-client-ts/moderation-context';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { writtenText } from '@libs/moderation-shared-ts/user-written';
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
    lessonId: null,
    puzzleTitle: null,
    gameId: null,
    matchResult: null,
    relatedUserId: null,
    relatedUsername: null,
    spaceId: null,
    spaceTitle: null,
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
    spaceTitle: writtenText('spaceTitle', 'Bob Club'),
  }),
  makeItem({
    id: 'publication:pub-1',
    kind: 'publication',
    createdAt: '2026-10-05T18:00:00.000Z',
    gameId: 'box-pusher',
    puzzleTitle: writtenText('puzzleTitle', 'My Box Trap'),
  }),
  makeItem({
    id: 'puzzle:comp-1',
    kind: 'puzzle',
    createdAt: '2026-10-03T18:00:00.000Z',
    gameId: 'box-pusher',
    puzzleTitle: writtenText('puzzleTitle', 'Warehouse One'),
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
    lessonId: 'develop-a-knight',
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
      <ModerationProvider rules={shippedModerationRules()}>
        <SurfaceStackProvider>
          <StaticAppRouterProvider router={router}>
            <SocialActivityFeedView
              isOwnProfile={true}
              loading={false}
              restricted={false}
              items={SAMPLE_ITEMS}
            />
          </StaticAppRouterProvider>
        </SurfaceStackProvider>
      </ModerationProvider>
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
      lessonId: 'castle-your-king',
    }),
    makeItem({
      id: 'lesson:2',
      kind: 'lesson',
      createdAt: '2026-12-08T19:00:00.000Z',
      gameId: 'board-tactics',
      lessonId: 'open-a-diagonal',
    }),
    makeItem({
      id: 'puzzle:1',
      kind: 'puzzle',
      createdAt: '2026-12-05T19:00:00.000Z',
      gameId: 'path-link',
      puzzleTitle: writtenText('puzzleTitle', 'Garden plots 6'),
    }),
  ];

  const { container } = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 1280, height: 800 }}>
      <ModerationProvider rules={shippedModerationRules()}>
        <SurfaceStackProvider>
          <StaticAppRouterProvider router={router}>
            <SocialActivityFeedView
              isOwnProfile={false}
              loading={false}
              restricted={false}
              items={sameDayItems}
            />
          </StaticAppRouterProvider>
        </SurfaceStackProvider>
      </ModerationProvider>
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
  ...['Ribbons 3', 'Ribbons 2', 'Ribbons 1'].map((title, index) =>
    makeItem({
      id: `puzzle:${String(index)}`,
      kind: 'puzzle',
      createdAt: `2026-12-09T05:5${String(7 - index)}:00.000Z`,
      gameId: 'path-link',
      puzzleTitle: writtenText('puzzleTitle', title),
      reactions: [{ emoji: 'fire', count: 1 }],
    })
  ),
  makeItem({
    id: 'friendship:bob',
    kind: 'friendship',
    createdAt: '2026-12-09T05:50:00.000Z',
    relatedUserId: 'bob',
    relatedUsername: writtenText('username', 'bob'),
  }),
  makeItem({
    id: 'friendship:cleo',
    kind: 'friendship',
    createdAt: '2026-12-09T05:40:00.000Z',
    relatedUserId: 'cleo',
    relatedUsername: writtenText('username', 'cleo'),
  }),
];

// regression: profile-activity-history-noisy
test('groups same-day activity into neutral lines with game art and friend avatars and no reactions', () => {
  const drawn: string[] = [];

  const { container } = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 1280, height: 800 }}>
      <ModerationProvider rules={shippedModerationRules()}>
        <SurfaceStackProvider>
          <StaticAppRouterProvider router={router}>
            <SocialActivityFeedView
              isOwnProfile={true}
              loading={false}
              restricted={false}
              items={NOISY_HISTORY}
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
      </ModerationProvider>
    </ThemeProvider>
  ));

  const entries = container.querySelectorAll(
    '[data-component="TimelineEntry"]'
  );
  expect(entries.length).toBe(2);
  for (const entry of entries) {
    expect(entry.getAttribute('data-tone')).toBe('neutral');
  }
  expect(container.querySelectorAll('[data-component="Badge"]').length).toBe(0);

  expect(screen.getByText('Solved 3 puzzles')).toBeDefined();
  expect(
    screen.getByText('Path link · Ribbons 3, Ribbons 2, Ribbons 1')
  ).toBeDefined();
  expect(screen.getByText('Made 2 new friends')).toBeDefined();
  expect(screen.getByRole('link', { name: 'bob' })).toBeDefined();
  expect(screen.getByRole('link', { name: 'cleo' })).toBeDefined();
  expect(screen.getByTestId('art-game-path-link')).toBeDefined();
  expect(screen.getByTestId('art-user-bob')).toBeDefined();
  expect(drawn).toEqual(['game:path-link', 'user:bob']);

  expect(screen.queryByText(/❤️|🔥/u)).toBeNull();
  expect(screen.queryByRole('button', { name: 'React' })).toBeNull();
  expect(
    container.querySelector('[data-testid^="activity-react-"]')
  ).toBeNull();
});

test('a title or lesson the rules refuse is never shown in the feed', () => {
  const rules = shippedModerationRules();
  const refused = makeItem({
    id: 'publication:pub-2',
    kind: 'publication',
    createdAt: '2026-10-05T18:00:00.000Z',
    gameId: 'box-pusher',
    puzzleTitle: writtenText('puzzleTitle', 'shit maze'),
  });
  expect(rules.at(0).checkWrite('puzzleTitle', 'shit maze').allowed).toBe(
    false
  );
  const { container } = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 414, height: 714 }}>
      <ModerationProvider rules={rules}>
        <SurfaceStackProvider>
          <StaticAppRouterProvider router={router}>
            <SocialActivityFeedView
              isOwnProfile={false}
              loading={false}
              restricted={false}
              items={[refused]}
            />
          </StaticAppRouterProvider>
        </SurfaceStackProvider>
      </ModerationProvider>
    </ThemeProvider>
  ));
  expect(screen.getByText('Published a puzzle')).toBeDefined();
  expect(container.textContent).toContain('Box pusher');
  expect(container.textContent).not.toContain('shit');
});
