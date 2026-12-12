import { LiveSpacePill } from '@pkgs/ui-root-client-ts/app-bar';
import { usePublishLiveSpace } from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ActiveSpaceSheetRowView } from './active-space-sheet-row';
import { ActiveSpacesDropdownView } from './active-spaces-dropdown';
import { MiniplayerSpaceSummaryView } from './miniplayer-space-summary';
import { SpaceStopOrLeaveButtonView } from './space-stop-or-leave-button';
import { SpacesScreenView } from './spaces-screen-view';
import {
  FRIEND_SPACE,
  HOSTED_SPACE,
  JOINED_SPACE,
  LOBBY_SPACES,
  LONG_SPACE,
} from './spaces-story.example';

type LiveSpaceRow = {
  readonly spaceId: string;
  readonly title: string;
  readonly hostName: string;
  readonly peopleCount: number | null;
  readonly canStop: boolean;
};

const LIVE_SPACES: readonly LiveSpaceRow[] = [
  {
    spaceId: HOSTED_SPACE.spaceId,
    title: HOSTED_SPACE.title,
    hostName: 'avery',
    peopleCount: 3,
    canStop: true,
  },
  {
    spaceId: JOINED_SPACE.spaceId,
    title: JOINED_SPACE.title,
    hostName: 'sam',
    peopleCount: 8,
    canStop: false,
  },
  {
    spaceId: FRIEND_SPACE.spaceId,
    title: FRIEND_SPACE.title,
    hostName: 'robin_42',
    peopleCount: null,
    canStop: false,
  },
  {
    spaceId: LONG_SPACE.spaceId,
    title: LONG_SPACE.title,
    hostName: 'a_really_long_username_that_goes',
    peopleCount: 2,
    canStop: false,
  },
];

type StoryArgs = {
  readonly spaces: readonly LiveSpaceRow[];
  readonly onStop: (spaceId: string) => void;
  readonly onLeave: (spaceId: string) => void;
};

function LiveSpacesPill(
  props: StoryArgs & { readonly placement: 'bar' | 'dock' }
): JSX.Element {
  const count = (): number => props.spaces.length;
  return (
    <ActiveSpacesDropdownView
      placement={props.placement === 'dock' ? 'top-end' : 'bottom-end'}
      trigger={(trigger) => (
        <LiveSpacePill
          {...trigger}
          title={`${String(count())} live spaces`}
          label={`Show your ${String(count())} live spaces`}
          placement={props.placement}
          onOpen={trigger.onPress}
        />
      )}
      rows={(close) => (
        <For each={props.spaces}>
          {(space) => (
            <ActiveSpaceSheetRowView
              spaceId={space.spaceId}
              onOpen={close}
              summary={
                <MiniplayerSpaceSummaryView
                  spaceId={space.spaceId}
                  title={space.title}
                  host={
                    <Text variant="caption" lines={1}>
                      {space.hostName}
                    </Text>
                  }
                  peopleCount={space.peopleCount}
                />
              }
              exit={
                <SpaceStopOrLeaveButtonView
                  canStop={space.canStop}
                  onPress={() =>
                    space.canStop
                      ? props.onStop(space.spaceId)
                      : props.onLeave(space.spaceId)
                  }
                />
              }
            />
          )}
        </For>
      )}
    />
  );
}

function PublishLiveSpace(props: { readonly pill: JSX.Element }): JSX.Element {
  usePublishLiveSpace(props.pill);
  return null;
}

function LiveSpacesOverLobby(props: StoryArgs): JSX.Element {
  const mode = useLayoutMode();
  return (
    <>
      <SpacesScreenView
        status="ready"
        hostedCount={2}
        spaces={LOBBY_SPACES}
        onStartSpace={fn(() => Promise.resolve())}
        onOpenSpace={fn()}
      />
      <PublishLiveSpace
        pill={
          <LiveSpacesPill
            {...props}
            placement={mode() === 'wide' ? 'bar' : 'dock'}
          />
        }
      />
    </>
  );
}

const meta = {
  id: 'screens-space-live-spaces',
  title: 'Screens/Space/Enter and leave/Live spaces',
  component: ActiveSpacesDropdownView,
  tags: ['autodocs'],
  parameters: { appRouter: true, controls: { exclude: ['spaces'] } },
  args: { spaces: LIVE_SPACES, onStop: fn(), onLeave: fn() },
  render: (args) => <LiveSpacesOverLobby {...args} />,
} satisfies Meta<StoryArgs>;
export default meta;
type Story = StoryObj<StoryArgs>;

/** Several spaces minimized at once: one pill counts them instead of naming one. */
export const Pill: Story = {};

/**
 * The pill opens the live spaces: each with its mark, name, host and how
 * many are there (no number for a space this device has stepped out of),
 * Stop on the one the viewer hosts and Leave on the others.
 */
export const Open: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Show your 4 live spaces' })
    );
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByRole('button', { name: 'Stop space' })
    ).toBeVisible();
    await expect(
      body.getAllByRole('button', { name: 'Leave space' })
    ).toHaveLength(3);
  },
};

/** Leave on a guest's row asks to leave that space. */
export const LeaveFromList: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Show your 4 live spaces' })
    );
    const body = within(canvasElement.ownerDocument.body);
    const [leave] = await body.findAllByRole('button', { name: 'Leave space' });
    if (leave === undefined) throw new Error('no Leave on a guest row');
    await userEvent.click(leave);
    await expect(args.onLeave).toHaveBeenCalledWith(JOINED_SPACE.spaceId);
  },
};
