import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SokobanPreview } from './sokoban-player';
import { TWO_CRATES } from './sokoban-player.example';

const meta = {
  id: 'screens-games-sokoban-preview',
  title: 'Screens/Space/Boards/Sokoban/Preview',
  component: SokobanPreview,
  tags: ['autodocs'],
  parameters: { appRouter: true },
  args: { definition: TWO_CRATES },
  render: (args) => (
    <StackVertical padding="md" gap="md">
      <H2 size="heading">Two crates</H2>
      <SokobanPreview {...args} />
    </StackVertical>
  ),
} satisfies Meta<typeof SokobanPreview>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The board as built, the worker and crates where they start. */
export const Default: Story = {};

/** A board this app cannot read says so instead of showing an empty space. */
export const Unreadable: Story = { args: { definition: 'not a board' } };
