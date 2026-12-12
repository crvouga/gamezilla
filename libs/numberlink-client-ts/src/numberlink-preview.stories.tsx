import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { NumberlinkPreview } from './numberlink-player';
import { FIVE_BY_FIVE } from './numberlink-player.example';

const meta = {
  id: 'screens-games-numberlink-preview',
  title: 'Screens/Space/Boards/Numberlink/Preview',
  component: NumberlinkPreview,
  tags: ['autodocs'],
  parameters: { appRouter: true },
  args: { definition: JSON.stringify(FIVE_BY_FIVE) },
  render: (args) => (
    <StackVertical padding="md" gap="md">
      <H2 size="heading">Five pairs</H2>
      <NumberlinkPreview {...args} />
    </StackVertical>
  ),
} satisfies Meta<typeof NumberlinkPreview>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The puzzle as published: endpoints only, no paths. */
export const Default: Story = {};

/** A puzzle this app cannot read says so instead of showing an empty space. */
export const Unreadable: Story = { args: { definition: 'not a drawing' } };
