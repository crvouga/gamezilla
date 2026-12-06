import { afterEach, expect, test } from 'bun:test';
import { SettingsScreenView } from '@libs/app-root-client-ts/settings-screen-view';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { renderChrome } from './render-chrome';

afterEach(cleanup);

function mountSettings(input: { readonly muted?: boolean } = {}) {
  const cues: UiCue[] = [];
  renderChrome(() => (
    <UiCueProvider value={(cue) => cues.push(cue)}>
      <SettingsScreenView
        connectivity="online"
        offline={false}
        canViewBilling={false}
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

test('with sounds on, a labelled volume shows how loud the sounds are', async () => {
  mountSettings();
  expect(screen.getAllByText('Volume').length).toBeGreaterThan(0);
  expect(screen.getByText('100 percent')).toBeTruthy();
  const slider = await screen.findByRole('slider', { name: 'Volume' });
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
