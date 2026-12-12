import { Handles } from '@libs/test-ids-shared-ts/handles';
import { ReturnToGame } from '@pkgs/game-ui-client-ts/return-to-game';
import { SPACE_STORY_VIEWPOINT_MATRIX } from '@pkgs/space-ui-client-ts/fixtures/space-story-globals';
import {
  type SpaceStoryViewpoint,
  spaceStoryViewpointOf,
} from '@pkgs/space-ui-client-ts/fixtures/space-story-viewpoint';
import type { SpacePerson as SpaceShellPerson } from '@pkgs/space-ui-client-ts/space-types';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { ComponentProps } from 'solid-js';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { encodeSpaceActionKey } from './space-home-actions';
import { SpaceHomeScreenView } from './space-home-screen-view';
import { SpaceOfferProvider } from './space-offer-context';
import {
  STORY_SPACE_CHROME,
  StorySpaceViewpoint,
} from './space-screen-chrome-story.example';

type HomeArgs = ComponentProps<typeof SpaceHomeScreenView>;
type HomeFrame = Omit<
  ComponentProps<typeof StorySpaceViewpoint>,
  'viewpoint' | 'children'
>;
type HomeContext = { readonly globals: Readonly<Record<string, unknown>> };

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

function home(args: HomeArgs, { globals }: HomeContext, frame: HomeFrame = {}) {
  const viewpoint = spaceStoryViewpointOf(globals);
  return (
    <StorySpaceViewpoint {...frame} viewpoint={viewpoint}>
      <SpaceHomeScreenView {...args} can={viewpoint.can} />
    </StorySpaceViewpoint>
  );
}

function homeHeading(viewpoint: SpaceStoryViewpoint): RegExp {
  if (viewpoint.paused) return /^Waiting to reconnect$/;
  if (viewpoint.following && viewpoint.can.chooseGame)
    return /^Watching game selection$/;
  return viewpoint.can.chooseGame ? /^Pick a game/ : /is choosing a game$/;
}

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
  parameters: { appRouter: true, controls: { exclude: ['games', 'can'] } },
  args: {
    games: GAMES,
    can: spaceStoryViewpointOf({}).can,
    onSelectGame: fn(),
  },
  render: (args, context) => home(args, context),
} satisfies Meta<typeof SpaceHomeScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

const HOST = { spaceViewpoint: 'host' } as const;

/**
 * The host's space before a game is picked, as the product wires it: the
 * catalogue's `Templates/Space/SpaceLauncher` (the stage template with the launcher) over
 * the space's own chrome and the registered games.
 */
export const HostChoosing: Story = { globals: HOST };

/**
 * The same space from the toolbar's viewpoint: the host picks, a guest
 * waits, a device that follows another watches, and an offline host
 * leaves everyone waiting to reconnect.
 */
export const Viewpoint: Story = {
  parameters: {
    spaceMatrix: SPACE_STORY_VIEWPOINT_MATRIX,
  },
  play: async ({ canvasElement, globals }) => {
    await expect(
      await within(canvasElement).findByRole('heading', {
        name: homeHeading(spaceStoryViewpointOf(globals)),
      })
    ).toBeVisible();
  },
};

const LONG_SPACE_NAME =
  'Friday game night with the whole family and friends from out of town';

/**
 * A long space name changes nothing on screen: away from a game the bar
 * keeps the name for screen readers only, so the launcher looks exactly as
 * it does for a short name.
 */
export const LongName: Story = {
  render: (args, context) =>
    home(args, context, { spaceName: LONG_SPACE_NAME }),
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(LONG_SPACE_NAME)
    ).toBeInTheDocument();
  },
};

/** Someone who cannot pick sees the same games and that the host is choosing. */
export const GuestWaiting: Story = { globals: { spaceViewpoint: 'guest' } };

/** Pressing a game as host selects it for the whole space. */
export const SelectGame: Story = {
  globals: HOST,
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
  globals: HOST,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId(Handles.spaceSettings));
    await expect(STORY_SPACE_CHROME.onSettings).toHaveBeenCalled();
  },
};

/** The host alone in their space: "Pick a game", every game fitted to one person. */
export const HostAlone: Story = {
  globals: HOST,
  render: (args, context) => home(args, context, { people: HOST_ONLY }),
};

/**
 * A full space (eight people and a bot): games that seat fewer than are
 * here say the rest watch, and the quick actions find opponents.
 */
export const ManyPeople: Story = {
  render: (args, context) => home(args, context, { people: FULL_ROOM }),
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
  globals: { spaceViewpoint: 'guestHostOffline' },
  render: (args, context) => home(args, context, { people: [] }),
};

/** Something just happened in the space: the activity button tells it in a few words. */
export const WithActivity: Story = {
  render: (args, context) =>
    home(args, context, {
      activity: {
        id: 'joined-jordan',
        text: 'jordan_plays joined',
        tone: 'arrival',
      },
    }),
};

/** The space is still being reached: its own bar over a loading stage. */
export const Loading: Story = {
  render: (args, context) => home(args, context, { status: 'loading' }),
};

/**
 * The viewer has an unfinished game elsewhere: the way back to it sits at
 * the top of the space's home, above the games.
 */
export const WithReturnToGame: Story = {
  render: (args, context) => (
    <SpaceOfferProvider offer={ReturnToGameOffer}>
      {home(args, context)}
    </SpaceOfferProvider>
  ),
};
