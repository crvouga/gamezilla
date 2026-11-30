import { expect, test } from 'bun:test';
import { SpaceBarDestinationsExample } from '@libs/app-root-client-ts/space-bar-destinations.example';
import { screen } from '@solidjs/testing-library';
import { renderChrome } from './render-chrome';

// regression: space-notifications-bare-bell
test.each([390, 1440])(
  'notification control fits the toolbar at %ipx',
  (width) => {
    const destinations: unknown[] = [];
    renderChrome(
      () => (
        <SpaceBarDestinationsExample
          onNavigate={(href) => destinations.push(href)}
        />
      ),
      { width, height: 844 }
    );
    const button = screen.getByRole('button', { name: 'Notifications' });
    if (width === 1440) {
      expect(button.textContent).toContain('Notifications');
    }
    expect(screen.getByTestId('tab-notifications-space-bar')).toBe(button);
    button.click();
    expect(destinations).toEqual(['/notifications']);
  }
);
