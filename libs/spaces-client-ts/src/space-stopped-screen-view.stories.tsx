import { Handles } from '@libs/test-ids-shared-ts/handles';
import {
  DoorOpenIcon,
  Gamepad2Icon,
  PowerIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SpaceStoppedScreenView } from './space-stopped-screen-view';
import { LONG_NAME } from './spaces-story.example';

const meta = {
  id: 'screens-space-stopped',
  title: 'Screens/Space/Enter and leave/Space stopped',
  component: SpaceStoppedScreenView,
  tags: ['autodocs'],
  parameters: { appRouter: true },
  args: {
    title: 'Friday game night',
    hostName: 'avery',
    onBackToSpaces: fn(),
  },
} satisfies Meta<typeof SpaceStoppedScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The host stopped the space: what it was, who hosted it, and the way back. */
export const Stopped: Story = {};

/** The host's profile is not on this device: the title alone. */
export const UnknownHost: Story = {
  args: { title: 'avery’s space', hostName: '' },
};

/**
 * Long titles and host names wrap in the body and truncate in the crumb; the
 * message sits centred near the top, as on every space that cannot go on.
 */
export const LongContent: Story = {
  args: {
    title:
      'The extremely long and very descriptive name of a space about board games',
    hostName: LONG_NAME.name,
  },
  play: async ({ canvasElement }) => {
    const title = await within(canvasElement).findByRole('heading', {
      level: 1,
    });
    const pane = title.closest('[data-space-row="stage"]');
    if (!pane) return;
    const frame = pane.getBoundingClientRect();
    const heading = title.getBoundingClientRect();
    await expect(
      Math.abs(heading.left + heading.right - frame.left - frame.right)
    ).toBeLessThan(3);
    await expect(heading.top).toBeLessThan(frame.top + frame.height / 2);
  },
};

/** Back to Spaces leaves the stopped space. */
export const BackToSpaces: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId(Handles.spaceStoppedBack));
    await expect(args.onBackToSpaces).toHaveBeenCalled();
  },
};

/** What this device kept of the space: the game it was on and its activity. */
export const WithHistory: Story = {
  args: {
    lastGame: 'Word Tiles',
    days: [
      {
        key: 'today',
        label: 'Today',
        rows: [
          {
            id: '3:0',
            text: 'The space stopped',
            time: '6:15 AM',
            icon: PowerIcon,
            tone: 'warning',
          },
          {
            id: '2:0',
            text: 'avery chose Word Tiles',
            time: '6:12 AM',
            icon: Gamepad2Icon,
            tone: 'brand',
          },
          {
            id: '1:0',
            text: 'jordan joined',
            time: '6:10 AM',
            icon: DoorOpenIcon,
            tone: 'success',
          },
        ],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByTestId(Handles.spaceStoppedLastGame)
    ).toHaveTextContent('It stopped while on Word Tiles');
    const list = canvas.getByTestId(Handles.spaceActivityList);
    await waitFor(() =>
      expect(
        [...list.querySelectorAll('[data-component="TimelineEntry"]')].map(
          (row) => row.textContent ?? ''
        )
      ).toEqual([
        expect.stringContaining('The space stopped'),
        expect.stringContaining('avery chose Word Tiles'),
        expect.stringContaining('jordan joined'),
      ])
    );
  },
};
