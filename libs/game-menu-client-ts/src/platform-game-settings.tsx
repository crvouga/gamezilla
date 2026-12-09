import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';
import type { GameSettings, GameSettingsRow } from './game-settings';

function DeviceTitle(): JSX.Element {
  return <Trans>Sound and theme</Trans>;
}

function DeviceCaption(): JSX.Element {
  return <Trans>Sounds, music and light or dark, on this device</Trans>;
}

const DEVICE_ROW: GameSettingsRow = {
  key: 'device',
  title: DeviceTitle,
  caption: DeviceCaption,
  opens: { kind: 'device' },
};

export function withPlatformSettings(
  own: GameSettings | undefined
): GameSettings {
  return {
    caption: own?.caption ?? DeviceCaption,
    subtitle: own?.subtitle,
    rows: [...(own?.rows ?? []), DEVICE_ROW],
  };
}
