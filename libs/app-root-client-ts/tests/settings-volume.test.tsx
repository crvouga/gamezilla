import { afterEach, expect, test } from 'bun:test';
import { SettingsScreenView } from '@libs/app-root-client-ts/settings-screen-view';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { renderChrome } from './render-chrome';

afterEach(cleanup);

function mountSettings(input: { readonly muted: boolean }) {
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
        canViewBilling={false}
        version="1.0.0"
        bugReportsWaiting={0}
        shakeToReport="unavailable"
        onShakeToReportChange={() => undefined}
        onAllowShakeToReport={() => undefined}
        onReportBug={() => undefined}
        onOfflineChange={() => undefined}
        onNavigate={() => undefined}
      />
    </UiCueProvider>
  ));
  return { volumes, cues };
}

test('with sounds on, a labelled volume shows how loud the sounds are', async () => {
  mountSettings({ muted: false });
  expect(screen.getAllByText('Volume').length).toBeGreaterThan(0);
  expect(screen.getByText('40 percent')).toBeTruthy();
  const slider = await screen.findByRole('slider', { name: 'Volume' });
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
