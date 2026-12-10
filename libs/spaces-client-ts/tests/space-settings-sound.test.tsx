import { afterEach, expect, mock, test } from 'bun:test';
import {
  SPACE_SETTINGS_HOME,
  type SpaceManagementPage,
} from '@libs/spaces-client-ts/space-management-context';
import { SpaceManagementView } from '@libs/spaces-client-ts/space-management-view';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

function openSettings(canManage: boolean) {
  const time = createHarnessClock();
  const [page, setPage] = createSignal<SpaceManagementPage>(
    SPACE_SETTINGS_HOME[canManage ? 'manager' : 'member']
  );
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <SpaceManagementView
            page={page()}
            onNavigate={setPage}
            onClose={mock()}
            spaceName="Game night"
            canManage={canManage}
            people={null}
            sharing={null}
          />
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  flush();
  return page;
}

const tabNames = () => screen.getAllByRole('tab').map((tab) => tab.textContent);

test('a guest opens Space settings straight onto Sound, with the Game music switch', () => {
  const page = openSettings(false);
  expect(page()).toEqual({ area: 'settings', tab: 'sound' });
  expect(tabNames()).toEqual(['Sound', 'People', 'Sharing']);
  expect(screen.getByTestId('settings-music-switch')).toBeTruthy();
  expect(screen.queryByTestId(Handles.spaceSettingsName)).toBeNull();
});

test('whoever manages the space keeps General first and reaches Sound beside it', () => {
  const page = openSettings(true);
  expect(page()).toEqual({ area: 'settings', tab: 'general' });
  expect(tabNames()).toEqual(['General', 'Sound', 'People', 'Sharing']);
  expect(screen.getByTestId(Handles.spaceSettingsName).textContent).toBe(
    'Game night'
  );
  fireEvent.click(screen.getByRole('tab', { name: 'Sound' }));
  flush();
  expect(page()).toEqual({ area: 'settings', tab: 'sound' });
  expect(screen.getByTestId('settings-music-switch')).toBeTruthy();
});
