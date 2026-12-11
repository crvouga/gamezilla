import { afterEach, beforeAll, expect, test } from 'bun:test';
import { preloadSpaceCards } from '@libs/spaces-client-ts/space-card-details';
import { SpacesLobbyView } from '@libs/spaces-client-ts/spaces-lobby-view';
import {
  HOSTED_SPACE,
  STOPPED_SPACES,
} from '@libs/spaces-client-ts/spaces-story.example';
import { StoppedSpacesView } from '@libs/spaces-client-ts/stopped-spaces-section';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';

beforeAll(() => preloadSpaceCards());
afterEach(cleanup);

function mount(spaces: typeof STOPPED_SPACES, stopped: typeof STOPPED_SPACES) {
  return renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 800 }}>
      <SpacesLobbyView
        status="ready"
        hostedCount={spaces.length}
        spaces={spaces}
        stopped={
          <StoppedSpacesView spaces={stopped} onOpenSpace={() => undefined} />
        }
        onOpenSpace={() => undefined}
      />
    </ThemeProvider>
  ));
}

test('stopped spaces sit in a collapsed section that opens on press', () => {
  mount([HOSTED_SPACE], STOPPED_SPACES);
  const section = screen.getByTestId(Handles.spacesStopped);
  const toggle = screen.getByRole('button', { name: 'Stopped spaces (2)' });
  expect(section).not.toBeNull();
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  for (const space of STOPPED_SPACES) {
    expect(
      screen.getByTestId(Handles.spaceLobbyCard(space.spaceId))
    ).not.toBeNull();
  }
});

test('with no stopped spaces there is no section', () => {
  mount([HOSTED_SPACE], []);
  expect(screen.queryByTestId(Handles.spacesStopped)).toBeNull();
});

test('stopped spaces are listed even when nothing is live', () => {
  mount([], STOPPED_SPACES);
  expect(screen.getByText('No spaces yet')).not.toBeNull();
  expect(
    screen.getByRole('button', { name: 'Stopped spaces (2)' })
  ).not.toBeNull();
});
