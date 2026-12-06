import { afterEach, expect, test } from 'bun:test';
import { SettingsScreenView } from '@libs/app-root-client-ts/settings-screen-view';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { renderChrome } from './render-chrome';

afterEach(cleanup);

function mountSettings(
  input: {
    readonly muted?: boolean;
    readonly canViewBilling?: () => boolean;
  } = {}
) {
  const cues: UiCue[] = [];
  renderChrome(() => (
    <UiCueProvider value={(cue) => cues.push(cue)}>
      <SettingsScreenView
        connectivity="online"
        offline={false}
        canViewBilling={input.canViewBilling?.() ?? false}
        version="1.0.0"
        bugReportsWaiting={0}
        onReportBug={() => undefined}
        onOfflineChange={() => undefined}
        onNavigate={() => undefined}
      />
    </UiCueProvider>
  ));
  if (input.muted) {
    fireEvent.click(screen.getByRole('switch', { name: 'Sound effects' }));
  }
  return { cues };
}

test('the first Settings render includes the volume control', () => {
  mountSettings();
  expect(screen.getAllByText('Volume').length).toBeGreaterThan(0);
  expect(screen.getByText('100 percent')).toBeTruthy();
  const slider = screen.getByRole('slider', { name: 'Volume' });
  expect(slider.getAttribute('aria-valuetext')).toBe('100 percent');
});

test('with sounds off, no volume is offered', () => {
  mountSettings({ muted: true });
  expect(screen.queryByRole('slider', { name: 'Volume' })).toBeNull();
  expect(screen.queryByText('Volume')).toBeNull();
});

test('moving the volume updates the displayed percent and commits with a cue', async () => {
  const settings = mountSettings();
  const slider = await screen.findByRole('slider', { name: 'Volume' });
  fireEvent.input(slider, { target: { value: '70' } });
  expect(screen.getByText('70 percent')).toBeTruthy();
  fireEvent.change(slider, { target: { value: '70' } });
  expect(settings.cues).toEqual(['tick', 'commit']);
});

test('Billing can become available without inserting a Settings row', () => {
  const [allowed, setAllowed] = createSignal(false);
  mountSettings({ muted: false, canViewBilling: allowed });
  const billing = screen
    .getByText('Billing')
    .closest<HTMLElement>('[data-billing-available]');
  if (billing === null) throw new Error('Billing slot was not rendered');
  expect(billing.getAttribute('data-billing-available')).toBe('false');
  expect(billing.getAttribute('aria-disabled')).toBe('true');

  setAllowed(true);
  flush();

  expect(screen.getByRole('link', { name: /Billing/ })).toBe(billing);
  expect(billing.getAttribute('data-billing-available')).toBe('true');
  expect(billing.getAttribute('aria-disabled')).toBeNull();
});
