import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ClientSqlScreenView } from './client-sql-screen-view';
import {
  STORY_PROFILE_ROWS,
  StorySqlNotebook,
  type StorySqlTable,
} from './client-sql-story.example';

const TABLES: readonly StorySqlTable[] = [
  { name: 'profiles', rows: STORY_PROFILE_ROWS },
  { name: 'friendships', rows: [] },
];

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

/** A saved query over this device's data: its rows in a result table. */
export const QueryResults: Story = {
  render: () => (
    <ClientSqlScreenView
      notebook={
        <StorySqlNotebook
          tables={TABLES}
          cells={[
            'SELECT username, rating, games_played, is_guest FROM profiles ORDER BY rating DESC',
          ]}
        />
      }
    />
  ),
};

/** A query that returns nothing, beside one that fails: each says so in its cell. */
export const EmptyAndFailedQueries: Story = {
  render: () => (
    <ClientSqlScreenView
      notebook={
        <StorySqlNotebook
          tables={TABLES}
          cells={[
            'SELECT * FROM friendships',
            'SELECT * FROM friend_requests WHERE status = 1',
          ]}
        />
      }
    />
  ),
};
