import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useOptionalSoundsPreference } from '@pkgs/sounds-client-ts/solid';
import { Volume2Icon, VolumeXIcon } from '@pkgs/ui-root-client-ts/icons';
import type { OverflowMenuAction } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { useRegisterCommands } from '@pkgs/ui-root-client-ts/register-command';
import { ThemeCommands } from '@pkgs/ui-root-client-ts/theme-commands';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, createSignal } from 'solid-js';

function useSoundsCommandState() {
  const provided = useOptionalSoundsPreference();
  if (provided !== undefined) return provided;
  const [muted, setMuted] = createSignal(false);
  return { muted, setMuted };
}

export function useSoundMenuAction(
  dataSet?: ComponentDataSet
): Accessor<OverflowMenuAction> {
  const { t } = useLingui();
  const prefs = useSoundsCommandState();
  return createMemo(() => {
    const muted = prefs.muted();
    return {
      id: 'sound',
      label: muted ? t`Unmute sound effects` : t`Mute sound effects`,
      icon: muted ? VolumeXIcon : Volume2Icon,
      onClick: () => prefs.setMuted(!muted),
      dataSet: { testid: 'global-menu-sound', ...dataSet },
    };
  });
}

/**
 * Registers sound mute and unmute commands with the command palette
 * while keeping sound state encapsulated inside the design system.
 */
export function SoundCommands(): JSX.Element {
  const { t } = useLingui();
  const prefs = useSoundsCommandState();
  useRegisterCommands(() => [
    {
      id: 'toggle-sound-effects',
      title: prefs.muted() ? t`Unmute sound effects` : t`Mute sound effects`,
      category: t`Preferences`,
      run: () => {
        prefs.setMuted(!prefs.muted());
      },
    },
  ]);
  return null;
}

/**
 * Registers theme and sound preference commands with the command palette.
 */
export function DesignSystemCommands(): JSX.Element {
  return (
    <>
      <ThemeCommands />
      <SoundCommands />
    </>
  );
}
