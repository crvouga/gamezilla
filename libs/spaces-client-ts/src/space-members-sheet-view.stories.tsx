import { present } from '@pkgs/assert-root-shared-ts/present';
import type { SpaceMatrix } from '@pkgs/space-ui-client-ts/fixtures/space-story-globals';
import {
  SPACE_STORY_VIEWPOINTS,
  spaceStoryViewpointOf,
} from '@pkgs/space-ui-client-ts/fixtures/space-story-viewpoint';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { PeopleExample } from './space-management.example';
import { SpaceMemberRosterView } from './space-member-roster-view';
import { withSpaceScreenBehind } from './space-screen-behind.example';
import { storyViewerMembers } from './space-screen-chrome-story.example';
import { faces, LONG_NAME, MEMBERS, UNSYNCED } from './spaces-story.example';

const meta = {
  id: 'screens-spaces-members',
  title: 'Screens/Space/Manage/People',
  component: SpaceMemberRosterView,
  tags: ['autodocs'],
  decorators: [withSpaceScreenBehind],
  parameters: { appRouter: true, controls: { exclude: ['members'] } },
  args: {
    onClose: fn(),
    onShare: fn(),
    onRemove: fn(),
    members: MEMBERS,
  },
  render: (args) => <PeopleExample {...args} />,
} satisfies Meta<Parameters<typeof PeopleExample>[0]>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The host (you, this tab), an idle guest, a guest, and a bot. */
export const Populated: Story = {};

/**
 * Who is here from the toolbar's viewpoint: the host may remove people,
 * but not from a device that follows another; a guest never may.
 */
export const Viewpoint: Story = {
  parameters: {
    spaceMatrix: {
      games: ['light-cycles'],
      viewpoints: SPACE_STORY_VIEWPOINTS,
    } satisfies SpaceMatrix,
  },
  render: (args, { globals }) => {
    const viewpoint = spaceStoryViewpointOf(globals);
    return (
      <PeopleExample
        {...args}
        guest={viewpoint.seat === 'guest'}
        presenceOnly={viewpoint.readOnly}
        members={storyViewerMembers(viewpoint)}
      />
    );
  },
  play: async ({ canvasElement, globals }) => {
    const viewpoint = spaceStoryViewpointOf(globals);
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog')
    );
    const removes = dialog.queryAllByRole('button', { name: /^Remove/ });
    const manages = viewpoint.can.managePeople && !viewpoint.readOnly;
    await expect(removes.length > 0).toBe(manages);
  },
};

function severalDevices(controller: 'here' | 'other' | 'absent') {
  return MEMBERS.map((member) => ({
    ...member,
    devices: member.isYou
      ? { count: controller === 'absent' ? 1 : 2, here: true, controller }
      : {
          count: member.idle || member.person?.bot ? 1 : 2,
          here: false,
          controller: 'other' as const,
        },
  }));
}

export const SeveralDevices: Story = {
  args: { members: severalDevices('here') },
};

export const Spectating: Story = {
  args: { members: severalDevices('other'), presenceOnly: true },
  play: async ({ canvasElement }) => {
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog')
    );
    await expect(dialog.getByText('This device · Spectating')).toBeVisible();
    await expect(dialog.getByText('Other device · In control')).toBeVisible();
    await expect(dialog.queryByRole('button', { name: 'Remove' })).toBeNull();
    await expect(dialog.queryByRole('tab', { name: 'Sharing' })).toBeNull();
  },
};

export const ControllerOffline: Story = {
  args: { members: severalDevices('absent'), presenceOnly: true },
};

export const HostInLobby: Story = {
  args: {
    members: MEMBERS.map((member, index) => ({
      ...member,
      isYou: index === 1,
      devices: {
        count: member.isHost ? 0 : 1,
        here: index === 1,
        controller: 'unknown' as const,
      },
    })),
    guest: true,
  },
};

export const Offline: Story = {
  args: {
    members: MEMBERS.filter((member) => member.isYou).map((member) => ({
      ...member,
      devices: null,
    })),
  },
};

export const HostOffline: Story = {
  args: { members: [], presenceOnly: true },
};

/** Nobody connected yet: Share sits right under the invitation. */
export const Empty: Story = { args: { members: [] } };

/** From the empty list, Share opens the space link in one press. */
export const ShareFromEmpty: Story = {
  args: { members: [] },
  play: async ({ args, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const sheet = await body.findByRole('dialog', {
      name: 'People in this space',
    });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Share' }));
    await expect(args.onShare).toHaveBeenCalledTimes(1);
  },
};

/** A long name truncates; a profile not on this device shows a plain face. */
export const LongContent: Story = {
  args: {
    members: [
      ...MEMBERS,
      ...faces([LONG_NAME, UNSYNCED]).map((face) => ({
        ...face,
        isYou: false,
        devices: { count: 1, here: false, controller: 'other' as const },
        idle: true,
        isHost: false,
      })),
    ],
  },
};

/** J8 from People: the host's Remove on a guest's row starts removing them. */
export const RemoveFromPeople: Story = {
  play: async ({ args, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const sheet = await body.findByRole('dialog', {
      name: 'People in this space',
    });
    const [remove] = within(sheet).getAllByRole('button', { name: 'Remove' });
    await userEvent.click(present(remove, 'Remove button on a guest row'));
    await expect(args.onRemove).toHaveBeenCalledTimes(1);
  },
};

export const Settings: Story = {
  args: { settings: true, onRename: fn() },
  play: async ({ args, canvasElement }) => {
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', {
        name: 'Space settings',
      })
    );
    const frame = dialog
      .getByRole('tab', { name: 'General' })
      .closest<HTMLElement>('[data-component="ModalContent"]');
    if (!frame) throw new Error('Space settings requires a modal frame');
    const height = frame.offsetHeight;
    await expect(height).toBeGreaterThan(0);
    await userEvent.click(dialog.getByRole('tab', { name: 'People' }));
    await expect(dialog.getByText(/This device/)).toBeVisible();
    await expect(frame.offsetHeight).toBe(height);
    await userEvent.click(dialog.getByRole('tab', { name: 'Sharing' }));
    await expect(
      dialog.getByRole('button', { name: 'Copy link' })
    ).toBeVisible();
    await expect(frame.offsetHeight).toBe(height);
    await userEvent.click(dialog.getByRole('tab', { name: 'Sound' }));
    await expect(
      dialog.getByRole('switch', { name: 'Game music' })
    ).toBeVisible();
    await expect(frame.offsetHeight).toBe(height);
    await userEvent.click(dialog.getByRole('tab', { name: 'General' }));
    await expect(frame.offsetHeight).toBe(height);
    await userEvent.click(dialog.getByRole('button', { name: 'Edit name' }));
    await expect(args.onRename).toHaveBeenCalled();
  },
};

/** Everyone in a space reaches its Settings: a guest lands on Sound, with no General tab. */
export const GuestSettings: Story = {
  args: { settings: true, guest: true },
  play: async ({ canvasElement }) => {
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', {
        name: 'Space settings',
      })
    );
    await expect(dialog.getByRole('tab', { name: 'Sound' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(dialog.queryByRole('tab', { name: 'General' })).toBeNull();
    await expect(
      dialog.getByRole('switch', { name: 'Game music' })
    ).toBeVisible();
  },
};
