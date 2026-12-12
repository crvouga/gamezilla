import { Handles } from '@libs/test-ids-shared-ts/handles';
import { ReturnToGame } from '@pkgs/game-ui-client-ts/return-to-game';
import type { SpacePerson as SpaceShellPerson } from '@pkgs/space-ui-client-ts/space-types';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SpaceControlSession } from './space-device-control-bar';
import { encodeSpaceActionKey } from './space-home-actions';
import { SpaceHomeScreenView } from './space-home-screen-view';
import { SpaceOfferProvider } from './space-offer-context';
import {
  STORY_SPACE_CHROME,
  StorySpaceFrame,
  storyViewerCan,
} from './space-screen-chrome-story.example';
import {
  AVERY,
  CASEY,
  GAMES,
  JORDAN,
  MORGAN,
  PLAYBOT,
  RILEY,
  ROBIN,
  SAM,
  TAYLOR,
} from './spaces-story.example';

const HOST_ONLY: readonly SpaceShellPerson[] = [
  { id: AVERY.id, kind: 'person', name: AVERY.name, host: true, you: true },
];

const FULL_ROOM: readonly SpaceShellPerson[] = [
  ...HOST_ONLY,
  ...[JORDAN, MORGAN, ROBIN, SAM, CASEY, RILEY, TAYLOR].map(
    (person): SpaceShellPerson => ({
      id: person.id,
      kind: 'person',
      name: person.name,
    })
  ),
  { id: PLAYBOT.id, kind: 'bot', name: PLAYBOT.name },
];

function ReturnToGameOffer() {
  return (
    <StackVertical
      width="full"
      maxWidth="prose"
      self="center"
      paddingX="lg"
      paddingTop="sm"
    >
      <ReturnToGame
        title="Your game is under way"
        action="Return to your game"
        placement="inline"
        kind="custom"
        onReturn={fn()}
      />
    </StackVertical>
  );
}

const meta = {
  id: 'screens-space-home',
  title: 'Screens/Space/Space home/Home',
  component: SpaceHomeScreenView,
  tags: ['autodocs'],
  parameters: { appRouter: true, controls: { exclude: ['games'] } },
  args: { games: GAMES, can: storyViewerCan(false), onSelectGame: fn() },
  render: (args) => (
    <StorySpaceFrame guest={!args.can.chooseGame}>
      <SpaceHomeScreenView {...args} />
    </StorySpaceFrame>
  ),
} satisfies Meta<typeof SpaceHomeScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The host's space before a game is picked, as the product wires it: the
 * catalogue's `Templates/Space/SpaceLauncher` (the stage template with the launcher) over
 * the space's own chrome and the registered games.
 */
export const HostChoosing: Story = {};

/** A long space name truncates in the bar; the launcher is unchanged. */
export const LongName: Story = {
  render: (args) => (
    <StorySpaceFrame spaceName="Friday game night with the whole family and friends from out of town">
      <SpaceHomeScreenView {...args} />
    </StorySpaceFrame>
  ),
};

/** Someone who cannot pick sees the same games and that the host is choosing. */
export const GuestWaiting: Story = { args: { can: storyViewerCan(true) } };

/** Pressing a game as host selects it for the whole space. */
export const SelectGame: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('game-menu-example-cards'));
    await expect(args.onSelectGame).toHaveBeenCalledWith('example-cards');
  },
};

/** J6: who is here is the top bar's first button, at every width. */
export const OpenPeople: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId(Handles.spaceMembersButton)
    );
    await expect(STORY_SPACE_CHROME.onMembers).toHaveBeenCalled();
  },
};

/** The host opens the space settings from the bar. */
export const OpenSettings: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId(Handles.spaceSettings));
    await expect(STORY_SPACE_CHROME.onSettings).toHaveBeenCalled();
  },
};

/** The host alone in their space: "Pick a game", every game fitted to one person. */
export const HostAlone: Story = {
  render: (args) => (
    <StorySpaceFrame people={HOST_ONLY}>
      <SpaceHomeScreenView {...args} />
    </StorySpaceFrame>
  ),
};

/**
 * A full space (eight people and a bot): games that seat fewer than are
 * here say the rest watch, and the quick actions find opponents.
 */
export const ManyPeople: Story = {
  render: (args) => (
    <StorySpaceFrame people={FULL_ROOM}>
      <SpaceHomeScreenView {...args} />
    </StorySpaceFrame>
  ),
};

/** The host's recent game actions sit under the quick actions, newest first. */
export const WithRecentActions: Story = {
  args: {
    recentActionKeys: [
      encodeSpaceActionKey('example-cards', 'vs-human'),
      encodeSpaceActionKey('example-board', 'vs-bot'),
      encodeSpaceActionKey('example-puzzle', 'puzzle-library'),
    ],
  },
};

/** A guest whose host has dropped off: the notice says the space will reconnect. */
export const GuestHostOffline: Story = {
  args: { can: storyViewerCan(true) },
  render: (args) => (
    <SpaceControlSession
      runsRoom={false}
      hostName={AVERY.name}
      hostOffline
      online
      following={false}
      onTakeControl={fn()}
    >
      <StorySpaceFrame guest people={[]}>
        <SpaceHomeScreenView {...args} />
      </StorySpaceFrame>
    </SpaceControlSession>
  ),
};

/** Something just happened in the space: the activity button tells it in a few words. */
export const WithActivity: Story = {
  render: (args) => (
    <StorySpaceFrame
      activity={{
        id: 'joined-jordan',
        text: 'jordan_plays joined',
        tone: 'arrival',
      }}
    >
      <SpaceHomeScreenView {...args} />
    </StorySpaceFrame>
  ),
};

/** The space is still being reached: its own bar over a loading stage. */
export const Loading: Story = {
  render: (args) => (
    <StorySpaceFrame status="loading">
      <SpaceHomeScreenView {...args} />
    </StorySpaceFrame>
  ),
};

/**
 * The viewer has an unfinished game elsewhere: the way back to it sits at
 * the top of the space's home, above the games.
 */
export const WithReturnToGame: Story = {
  render: (args) => (
    <SpaceOfferProvider offer={ReturnToGameOffer}>
      <StorySpaceFrame>
        <SpaceHomeScreenView {...args} />
      </StorySpaceFrame>
    </SpaceOfferProvider>
  ),
};
