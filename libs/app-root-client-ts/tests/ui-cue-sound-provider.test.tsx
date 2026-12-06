import { expect, test } from 'bun:test';
import { DenialModalView } from '@libs/permissions-client-ts/denial-modal-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { DesignSystemProvider } from '@pkgs/design-system-client-ts/design-system-provider';
import { UI_SOUND_THEME } from '@pkgs/design-system-client-ts/ui-sound-theme';
import { createInMemoryAudioPlaybackPort } from '@pkgs/sounds-shared-ts/in-memory-audio-playback-port';
import { recordAudioPlayback } from '@pkgs/sounds-shared-ts/recording-audio-playback-port';
import { soundAssetUrls } from '@pkgs/sounds-shared-ts/sound-urls';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { HouseIcon } from '@pkgs/ui-root-client-ts/icons';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import { fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

function LimitedSpaceAction(): JSX.Element {
  const [visible, setVisible] = createSignal(false);
  const start = useMutationButton({
    operation: async (): Promise<'declined'> => {
      await Promise.resolve();
      setVisible(true);
      return 'declined';
    },
    labels: { idle: 'New space', success: 'Ready' },
  });
  return (
    <>
      <Button {...start.buttonProps} />
      <DenialModalView
        denial={{
          title: 'Hosting limit reached',
          icon: HouseIcon,
          dataSet: {},
        }}
        visible={visible()}
        onDismiss={() => setVisible(false)}
      />
    </>
  );
}

const WARNING = soundAssetUrls[UI_SOUND_THEME.warning];

// regression: hosting-limit-sounds-like-success
test('a refused New space action plays only the hosting limit alert', async () => {
  const audio = recordAudioPlayback(createInMemoryAudioPlaybackPort());
  const { clock, timers } = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      <DesignSystemProvider
        audio={audio}
        fixedLayout={{ width: 1024, height: 768 }}
      >
        <SurfaceStackProvider>
          <LimitedSpaceAction />
        </SurfaceStackProvider>
      </DesignSystemProvider>
    </ClockProvider>
  ));
  flush();
  fireEvent.click(screen.getByRole('button', { name: 'New space' }));
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
  flush();
  expect(
    screen.getByRole('dialog', { name: 'Hosting limit reached' })
  ).toBeTruthy();
  expect(audio.playedSources()).toEqual([WARNING]);

  fireEvent.click(screen.getByRole('button', { name: 'OK' }));
  flush();
  expect(screen.getByRole('button', { name: 'New space' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Ready' })).toBeNull();
});
