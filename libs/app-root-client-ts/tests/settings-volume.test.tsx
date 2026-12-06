import { afterEach, expect, test } from 'bun:test';
import { SettingsScreenView } from '@libs/app-root-client-ts/settings-screen-view';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { renderChrome } from './render-chrome';

afterEach(cleanup);

function mountSettings(input: {
  readonly muted: boolean;
  readonly canViewBilling?: () => boolean;
}) {
  const volumes: number[] = [];
  const cues: UiCue[] = [];
  renderChrome(() => (
    <UiCueProvider value={(cue) => cues.push(cue)}>
      <SettingsScreenView
        muted={input.muted}
        onMutedChange={() => undefined}
        volume={40}
        onVolumeChange={(percent) => volumes.push(percent)}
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
  return { volumes, cues };
}

test('the first Settings render includes the volume control', () => {
  mountSettings({ muted: false });
  expect(screen.getAllByText('Volume').length).toBeGreaterThan(0);
  expect(screen.getByText('40 percent')).toBeTruthy();
  const slider = screen.getByRole('slider', { name: 'Volume' });
  expect(slider.getAttribute('aria-valuetext')).toBe('40 percent');
});

test('with sounds off, no volume is offered', () => {
  mountSettings({ muted: true });
  expect(screen.queryByRole('slider', { name: 'Volume' })).toBeNull();
  expect(screen.queryByText('Volume')).toBeNull();
});

test('moving the volume reports the new percent and commits with a cue the person hears at that level', async () => {
  const settings = mountSettings({ muted: false });
  const slider = await screen.findByRole('slider', { name: 'Volume' });
  fireEvent.input(slider, { target: { value: '70' } });
  expect(settings.volumes).toEqual([70]);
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
