import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { MenuSection } from '../menu-section/index';
import { ThemePreferenceRow } from './index';

const meta = {
  id: 'components-inputs-themepreferencerow',
  title: 'Molecules/ThemePreferenceRow',
  component: ThemePreferenceRow,
  tags: ['autodocs'],
} satisfies Meta<typeof ThemePreferenceRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const States: Story = {
  render: () => (
    <ExampleRoot>
      <MenuSection title="Preferences" description="On this device">
        <ThemePreferenceRow />
      </MenuSection>
    </ExampleRoot>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const light = await canvas.findByRole('radio', { name: 'Light' });
    await userEvent.click(light);
    await expect(light).toHaveAttribute('aria-checked', 'true');
    const dark = await canvas.findByRole('radio', { name: 'Dark' });
    await userEvent.click(dark);
    await expect(dark).toHaveAttribute('aria-checked', 'true');
  },
};
