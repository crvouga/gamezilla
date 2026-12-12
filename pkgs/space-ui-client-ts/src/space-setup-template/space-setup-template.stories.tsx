import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  expectSpaceBarActions,
  SPACE_STORY_FIXTURE,
  SPACE_STORY_GAMES,
  type SpaceMatrix,
  spaceStoryGame,
} from '../../storybook/fixtures/space-story-globals';
import {
  SPACE_STORY_VIEWPOINTS,
  type SpaceStoryViewpoint,
  spaceStoryViewpointOf,
} from '../../storybook/fixtures/space-story-viewpoint';
import { SpaceSetupTemplate } from './index';
import SpaceSetupTemplateExample, {
  type SpaceSetupTemplateExampleProps,
} from './space-setup-template.example';

type Args = Omit<
  SpaceSetupTemplateExampleProps,
  'game' | 'viewpoint' | 'ready'
> & {
  ready?: boolean | undefined;
};

const meta = {
  id: 'space-setting-up',
  title: 'Templates/Space/SpaceSetupTemplate',
  component: SpaceSetupTemplate,
  tags: ['autodocs', 'viewport-responsive'],
  args: {
    onBack: fn(),
    onMembers: fn(),
    onSettings: fn(),
    onMinimize: fn(),
    onLeave: fn(),
    onStop: fn(),
    onPersonAction: fn(),
    onReadyChange: fn(),
    onStart: fn(),
    onChangeGame: fn(),
    onGameAction: fn(),
  },
  argTypes: { ready: { control: 'boolean' } },
  parameters: { layout: 'fullscreen', controls: { include: ['ready'] } },
  render: (args, { globals }) => {
    const viewpoint = spaceStoryViewpointOf(globals);
    return (
      <SpaceSetupTemplateExample
        {...args}
        game={SPACE_STORY_FIXTURE[spaceStoryGame(globals)]}
        viewpoint={viewpoint}
        ready={args.ready ?? viewpoint.seat === 'host'}
      />
    );
  },
} satisfies Meta<Args>;
export default meta;

type Story = StoryObj<Args>;

async function expectSetupActions(
  args: Args,
  canvasElement: HTMLElement,
  viewpoint: SpaceStoryViewpoint
): Promise<void> {
  const canvas = within(canvasElement);
  const host = viewpoint.can.setUpGame;
  const action = host
    ? canvas.getByRole('button', { name: /^Start / })
    : canvas.getByRole('button', { name: "I'm ready" });
  if (viewpoint.readOnly) {
    await expect(action).toBeDisabled();
    return;
  }
  await userEvent.click(action);
  if (host) await expect(args.onStart).toHaveBeenCalledTimes(1);
  else await expect(args.onReadyChange).toHaveBeenCalledWith(true);
}

/**
 * bob's space while bob sets up the toolbar's game, seen from the
 * toolbar's viewpoint. The host sets it up with the game's own controls and starts it
 * once everyone is ready; a guest sees the settings read-only, each
 * player's seat on the data line, and I'm ready as the one action. A
 * device that follows another, or waits on an offline host, sees the same
 * screen with its action disabled. Hearts fills its empty seats with bots.
 */
export const Screen: Story = {
  parameters: {
    spaceMatrix: {
      games: SPACE_STORY_GAMES,
      viewpoints: SPACE_STORY_VIEWPOINTS,
    } satisfies SpaceMatrix,
  },
  play: async ({ args, canvasElement, globals }) => {
    const viewpoint = spaceStoryViewpointOf(globals);
    if (!viewpoint.can.setUpGame)
      await expect(
        within(canvasElement).getByRole('heading', {
          name: /^bob is setting up /,
        })
      ).toBeVisible();
    await expectSetupActions(args, canvasElement, viewpoint);
    await expectSpaceBarActions(canvasElement, viewpoint);
  },
};
