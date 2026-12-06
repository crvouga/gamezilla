import { CommandRegistryProvider } from '@pkgs/ui-root-client-ts/command-registry-context';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { DesignSystemProvider } from '../design-system-provider';
import {
  DesignSystemCommands,
  MusicToggleButton,
  SoundPreferenceRows,
} from './index';

const meta = {
  id: 'molecules-sound-preference-rows',
  title: 'Molecules/SoundPreferenceRows',
  component: SoundPreferenceRows,
  tags: ['autodocs'],
} satisfies Meta<typeof SoundPreferenceRows>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Encapsulated mute switch and volume slider bound to design-system preferences. */
export const States: Story = {
  render: () => (
    <DesignSystemProvider fixedLayout={{ width: 640, height: 360 }}>
      <CommandRegistryProvider>
        <DesignSystemCommands />
        <MenuSection title="Preferences" description="On this device">
          <SoundPreferenceRows />
        </MenuSection>
        <MusicToggleButton testId="sample-sound-controls" />
      </CommandRegistryProvider>
    </DesignSystemProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = await canvas.findByRole('switch', { name: 'Sound effects' });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
  },
};
