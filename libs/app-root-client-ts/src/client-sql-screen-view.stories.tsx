import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ClientSqlScreenView } from './client-sql-screen-view';
import { StorySqlNotebook } from './client-sql-story.example';

const meta = {
  id: 'screens-inspector-client-sql',
  title: 'Screens/Inspector/Client SQL',
  component: ClientSqlScreenView,
  tags: ['autodocs'],
  parameters: { appRouter: true, controls: { exclude: ['notebook'] } },
} satisfies Meta<typeof ClientSqlScreenView>;
export default meta;
type Story = StoryObj<typeof ClientSqlScreenView>;

/** A fresh local database with nothing in it yet. */
export const EmptyDatabase: Story = {
  render: () => <ClientSqlScreenView notebook={<StorySqlNotebook />} />,
};
