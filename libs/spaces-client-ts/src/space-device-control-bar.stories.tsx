import { useTimers } from '@pkgs/clock-client-ts/solid';
import { SPACE_STORY_VIEWPOINT_MATRIX } from '@pkgs/space-ui-client-ts/fixtures/space-story-globals';
import {
  type SpaceStoryViewpoint,
  spaceStoryViewpointOf,
  spaceStoryViewpointWith,
} from '@pkgs/space-ui-client-ts/fixtures/space-story-viewpoint';
import type { SpaceActivityPill } from '@pkgs/space-ui-client-ts/space-types';
import { advanceStoryTime } from '@pkgs/ui-root-client-ts/story-time';
import { createEffect, createSignal } from 'solid-js';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  SpaceControlSession,
  SpaceDeviceControlBar,
} from './space-device-control-bar';
import { SpaceHomeScreenView } from './space-home-screen-view';
import {
  StorySpaceFrame,
  StorySpaceViewpoint,
  storyViewerPeople,
} from './space-screen-chrome-story.example';
import { AVERY, GAMES, MORGAN } from './spaces-story.example';

type SessionArgs = Parameters<typeof SpaceDeviceControlBar>[0];

function sessionViewpoint(
  args: SessionArgs & { readonly singleDevice?: boolean }
): SpaceStoryViewpoint {
  return spaceStoryViewpointWith(args.runsRoom === true ? 'host' : 'guest', {
    following: args.following,
    online: args.online,
    hostOffline: !!args.hostOffline,
    multipleDevices: !args.singleDevice && !args.controllerAbsent,
  });
}

function SessionStory(
  args: SessionArgs & {
    readonly activity?: SpaceActivityPill;
    readonly singleDevice?: boolean;
  }
) {
  const viewpoint = () => sessionViewpoint(args);
  const people = () =>
    storyViewerPeople(viewpoint()).filter((person) => {
      if (!args.online || args.hostOffline)
        return viewpoint().seat === 'host' && person.host;
      return !args.offlineGuests?.includes(person.name);
    });
  return (
    <SpaceControlSession {...args} hostName={AVERY.name}>
      <StorySpaceFrame
        viewpoint={viewpoint()}
        people={people()}
        activity={args.activity}
        controllerAbsent={args.controllerAbsent}
      >
        <SpaceHomeScreenView
          games={GAMES}
          can={viewpoint().can}
          onSelectGame={() => undefined}
        />
      </StorySpaceFrame>
    </SpaceControlSession>
  );
}

function TransitionStory(
  props: SessionArgs & { readonly event: 'return' | 'handoff' }
) {
  const timers = useTimers();
  const [changed, setChanged] = createSignal(false);
  createEffect(
    () => props.event,
    () => {
      const timer = timers.setTimeout(() => setChanged(true), 600);
      return () => timers.clearTimeout(timer);
    }
  );
  return (
    <SessionStory
      {...props}
      following={props.event === 'handoff' && changed()}
      hostOffline={props.event === 'return' && !changed()}
    />
  );
}

const meta = {
  id: 'screens-space-device-control',
  title: 'Screens/Space/Space home/Several devices',
  component: SpaceDeviceControlBar,
  tags: ['autodocs'],
  parameters: { appRouter: true },
  args: { runsRoom: true, following: true, online: true, onTakeControl: fn() },
  render: (args) => <SessionStory {...args} />,
} satisfies Meta<typeof SpaceDeviceControlBar>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Another device plays; this one watches and may take over. */
export const Following: Story = {};

/** This device plays, with another one connected. */
export const InControl: Story = { args: { following: false } };

export const HostOneDevice: Story = {
  args: { following: false },
  render: (args) => <SessionStory {...args} singleDevice />,
};
export const ControllerDisconnected: Story = {
  args: { controllerAbsent: true },
};
export const HostOfflineSolo: Story = {
  args: { following: false, online: false },
};
export const GuestSpectating: Story = { args: { runsRoom: false } };
export const GuestInControl: Story = {
  args: { runsRoom: false, following: false },
};
export const GuestOffline: Story = {
  args: { runsRoom: false, following: false, online: false },
};
export const GuestMirrorOffline: Story = {
  args: { runsRoom: false, online: false },
};
export const GuestCheckingHost: Story = {
  args: { runsRoom: false, following: false, checking: true },
};
export const GuestHostOffline: Story = {
  args: { runsRoom: false, following: false, hostOffline: true },
};
export const GuestMirrorHostOffline: Story = {
  args: { runsRoom: false, hostOffline: true },
};
export const GuestHostMirrorOnly: Story = {
  args: { runsRoom: false, following: false, hostWaiting: true },
};
export const GuestDisconnected: Story = {
  args: { following: false, offlineGuests: MORGAN.name },
};
export const OtherGuestDisconnected: Story = {
  args: { runsRoom: false, following: false, offlineGuests: MORGAN.name },
};

export const HostReturns: Story = {
  args: { runsRoom: false },
  render: (args) => <TransitionStory {...args} event="return" />,
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(
        /avery is offline/
      )
    ).toBeVisible();
    advanceStoryTime(canvasElement, 600);
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(
        'Reconnected to the space.'
      )
    ).toBeVisible();
  },
};

export const ControlMovedElsewhere: Story = {
  render: (args) => <TransitionStory {...args} event="handoff" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByTestId('space-device-control-status')
    ).toBeEmptyDOMElement();
    advanceStoryTime(canvasElement, 600);
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(
        'Control moved to another device.'
      )
    ).toBeVisible();
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Stop space' })).toBeDisabled()
    );
  },
};

export const GuestReturns: Story = {
  args: { following: false },
  render: (args) => (
    <SessionStory
      {...args}
      activity={{ id: 'back', text: 'morgan is back', tone: 'arrival' }}
    />
  ),
};

/** Taking over is on its way. */
export const Switching: Story = { args: { pending: true } };

/** Taking over did not go through: why, beside the button to try again. */
export const SwitchFailed: Story = { args: { failed: true } };

/** Offline, taking over waits for the connection. */
export const Offline: Story = { args: { online: false } };

/** Use this device takes control. */
export const TakeControl: Story = {
  render: (args) => {
    const [following, setFollowing] = createSignal(true);
    return (
      <SessionStory
        {...args}
        following={following()}
        onTakeControl={() => {
          args.onTakeControl();
          setFollowing(false);
        }}
      />
    );
  },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole('button', {
        name: 'Take over on this device',
      })
    );
    await expect(args.onTakeControl).toHaveBeenCalled();
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(
        'Control moved here.'
      )
    ).toBeVisible();
    advanceStoryTime(canvasElement, 5000);
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() =>
      expect(body.queryByText('Control moved here.')).toBeNull()
    );
  },
};

/**
 * The device bar from the toolbar's viewpoint: one story per person and
 * device, so each reads the same space the way that device does.
 */
export const Viewpoint: Story = {
  parameters: {
    spaceMatrix: SPACE_STORY_VIEWPOINT_MATRIX,
  },
  render: (_args, { globals }) => {
    const viewpoint = spaceStoryViewpointOf(globals);
    return (
      <StorySpaceViewpoint viewpoint={viewpoint}>
        <SpaceHomeScreenView
          games={GAMES}
          can={viewpoint.can}
          onSelectGame={() => undefined}
        />
      </StorySpaceViewpoint>
    );
  },
  play: async ({ canvasElement, globals }) => {
    const viewpoint = spaceStoryViewpointOf(globals);
    const stop = within(canvasElement).queryByRole('button', {
      name: 'Stop space',
    });
    if (!viewpoint.runsRoom) await expect(stop).toBeNull();
    else if (viewpoint.following) await expect(stop).toBeDisabled();
    else await expect(stop).toBeEnabled();
  },
};
