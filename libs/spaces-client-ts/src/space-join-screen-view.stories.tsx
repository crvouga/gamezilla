import { Handles } from '@libs/test-ids-shared-ts/handles';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SpaceJoinScreenView } from './space-join-screen-view';
import { FRIEND_SPACE, JOINED_SPACE, LONG_SPACE } from './spaces-story.example';

const meta = {
  id: 'screens-space-join',
  title: 'Screens/Space/Enter and leave/Join space',
  component: SpaceJoinScreenView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: ['space'] },
  },
  args: {
    title: JOINED_SPACE.title,
    status: 'live',
    connection: 'ready',
    needsConnection: false,
    space: JOINED_SPACE,
    canLeave: false,
    joinPending: false,
    joinDisabled: false,
    onJoin: fn(() => Promise.resolve()),
    onJoinPhaseChange: fn(),
    onLeave: fn(),
    onBackToSpaces: fn(),
    onRetry: fn(() => Promise.resolve()),
  },
} satisfies Meta<typeof SpaceJoinScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A live space with guests: who hosts, who is there (host first), and Join. */
export const Live: Story = {
  // regression: space-join-badge-above-title
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = await canvas.findByRole('heading', {
      name: JOINED_SPACE.title,
    });
    const badge = canvas.getByText('Live').getBoundingClientRect();
    const heading = title.getBoundingClientRect();
    await expect(
      Math.abs(badge.top + badge.bottom - heading.top - heading.bottom)
    ).toBeLessThan(4);
  },
};

/** A live space with only its host in it: one person here, still Join. */
export const LiveNoGuests: Story = {
  args: { title: FRIEND_SPACE.title, space: FRIEND_SPACE },
};

/** The host's connection is still being checked: no Join until it is known. */
export const CheckingHost: Story = { args: { connection: 'loading' } };

/** An earlier join was not confirmed: Join offers to check again. */
export const JoinNotConfirmed: Story = { args: { joinPending: true } };

/** Joining was tried without a connection: said plainly above the space. */
export const JoinNeedsConnection: Story = {
  args: { needsConnection: true },
  // The pair keeps every Join state's order: Back to Spaces outlined on
  // the left, Reconnect and join filled on the right: the command says the
  // connection is what it waits on, with or without the toast.
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const back = await canvas.findByRole('button', { name: 'Back to Spaces' });
    await expect(back).toHaveAttribute('data-variant', 'outline');
    const join = canvas.getByTestId(Handles.spaceJoin);
    await expect(join).toHaveAttribute('data-variant', 'solid');
    await expect(join).toHaveTextContent('Reconnect and join');
  },
};

/**
 * The device has nothing on this space and cannot ask the server: Try again
 * asks it, filled on the right, as in every recovery pair.
 */
export const Offline: Story = {
  args: {
    status: 'offline',
    connection: 'offline',
    needsConnection: true,
    space: null,
    title: null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const back = await canvas.findByRole('button', { name: 'Back to Spaces' });
    await expect(back).toHaveAttribute('data-variant', 'outline');
    await expect(canvas.getByTestId(Handles.spaceJoinRetry)).toHaveAttribute(
      'data-variant',
      'solid'
    );
  },
};

/** The host is away: a person on the list may still leave it. */
export const HostOffline: Story = {
  args: { connection: 'host-offline', canLeave: true },
};

/** The host is away and the viewer is not on its list: nothing to press. */
export const HostOfflineNotOnList: Story = {
  args: { connection: 'host-offline', canLeave: false },
};

/** Still reading the space from this device or the server. */
export const Loading: Story = {
  args: { status: 'loading', space: null, title: null },
};

/** Not the host's friend nor added: told so, never a dead Join. */
export const Unavailable: Story = {
  args: { status: 'unavailable', space: null, title: null },
};

/** The server answered and there is no such space. */
export const Missing: Story = {
  args: { status: 'missing', space: null, title: null },
};

/** Long titles and names truncate on the card and in the breadcrumb. */
export const LongContent: Story = {
  args: { title: LONG_SPACE.title, space: LONG_SPACE },
};

/** Pressing Join runs the join and shows its progress in place. */
export const Join: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId(Handles.spaceJoin));
    await expect(args.onJoin).toHaveBeenCalled();
  },
};

/** Presses the bar's Back to Spaces and checks it leaves for the lobby. */
const pressBackToSpaces: NonNullable<Story['play']> = async ({
  args,
  canvasElement,
}) => {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByRole('button', { name: 'Back to Spaces' })
  );
  await expect(args.onBackToSpaces).toHaveBeenCalledTimes(1);
};

/** J10: offline, the bar's Back to Spaces leaves for the lobby. */
export const OfflineBack: Story = {
  args: { ...Offline.args },
  play: pressBackToSpaces,
};

/** J10: a space that can't be joined, the bar's Back to Spaces leaves. */
export const UnavailableBack: Story = {
  args: { ...Unavailable.args },
  play: pressBackToSpaces,
};

/** J10: a dead link, the bar's Back to Spaces leaves. */
export const MissingBack: Story = {
  args: { ...Missing.args },
  play: pressBackToSpaces,
};
