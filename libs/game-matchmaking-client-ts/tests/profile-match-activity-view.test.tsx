import { afterEach, expect, test } from 'bun:test';
import {
  EMPTY_ACTIVITY,
  POPULATED_ACTIVITY,
} from '@libs/game-matchmaking-client-ts/profile-match-activity.example';
import { ProfileMatchActivityView } from '@libs/game-matchmaking-client-ts/profile-match-activity-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { cleanup, within } from '@solidjs/testing-library';

afterEach(cleanup);

test('all-time figures stay distinct from the five dated match results', () => {
  const { container } = renderWithI18n(() => (
    <ProfileMatchActivityView
      state={POPULATED_ACTIVITY}
      onRetry={() => undefined}
    />
  ));
  const view = within(container);
  expect(view.getByTestId('profile-matches-finished').textContent).toContain(
    '12'
  );
  const feed = within(view.getByTestId('profile-match-activity-feed'));
  expect(feed.getAllByText(/^Started /)).toHaveLength(5);
  expect(feed.getAllByText('Won')).toHaveLength(2);
  expect(feed.getAllByText('Lost')).toHaveLength(2);
  expect(feed.getAllByText('Draw')).toHaveLength(1);
});

test('an empty match record shows zero and explains where to find an opponent', () => {
  const { container } = renderWithI18n(() => (
    <ProfileMatchActivityView
      state={EMPTY_ACTIVITY}
      onRetry={() => undefined}
    />
  ));
  const view = within(container);
  expect(view.getByTestId('profile-matches-won').textContent).toContain('0');
  expect(
    view.getByTestId('profile-match-activity-empty').textContent
  ).toContain('Find an opponent in a space');
  expect(view.queryByTestId('profile-match-activity-feed')).toBeNull();
});

// regression: layout-shift-profile-match-reading
test('while the local database is still being read the cards keep their place', () => {
  const { container } = renderWithI18n(() => (
    <ProfileMatchActivityView
      state={{ kind: 'reading' }}
      onRetry={() => undefined}
    />
  ));
  const view = within(container);
  expect(view.getByText('Match stats')).toBeDefined();
  expect(view.getByText('Recent match activity')).toBeDefined();
  expect(view.getByText('Finished')).toBeDefined();
  expect(view.queryByTestId('profile-matches-finished')).toBeNull();
});
