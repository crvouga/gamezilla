import { Show } from 'solid-js';
import { expect, fn, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  expectSpaceBarActions,
  SPACE_STORY_GAMES,
  SPACE_STORY_PLAY_FIXTURE,
  type SpaceMatrix,
  spaceStoryGame,
} from '../../storybook/fixtures/space-story-globals';
import {
  SPACE_STORY_VIEWPOINTS,
  spaceStoryViewpointOf,
} from '../../storybook/fixtures/space-story-viewpoint';
import { SpaceInGameTemplate } from './index';
import SpaceInGameTemplateExample, {
  type SpaceInGameStoryParameters,
  type SpaceInGameTemplateExampleProps,
} from './space-in-game-template.example';

type Args = Omit<SpaceInGameTemplateExampleProps, 'game' | 'viewpoint'>;

const meta = {
  id: 'space-in-game',
  title: 'Templates/Space/SpaceInGameTemplate',
  component: SpaceInGameTemplate,
  tags: ['autodocs', 'viewport-responsive'],
  args: {
    onBack: fn(),
    onMembers: fn(),
    onSettings: fn(),
    onMinimize: fn(),
    onLeave: fn(),
    onStop: fn(),
    onPersonAction: fn(),
    onGameAction: fn(),
  },
  parameters: { layout: 'fullscreen', controls: { disable: true } },
  render: (
    args,
    {
      globals,
      parameters,
    }: {
      globals: Record<string, unknown>;
      parameters: Partial<SpaceInGameStoryParameters>;
    }
  ) => {
    const game = spaceStoryGame(globals);
    const viewpoint = spaceStoryViewpointOf(globals);
    const ChessExample = parameters.spaceInGameChessExample;
    if (game === 'chess' && !ChessExample)
      throw new Error(
        'The chess space story requires its chess preview annotation'
      );
    return (
      <Show
        when={game !== 'chess' && SPACE_STORY_PLAY_FIXTURE[game]}
        fallback={
          ChessExample && <ChessExample {...args} viewpoint={viewpoint} />
        }
      >
        {(fixture) => (
          <SpaceInGameTemplateExample
            {...args}
            game={fixture()}
            viewpoint={viewpoint}
          />
        )}
      </Show>
    );
  },
} satisfies Meta<Args>;
export default meta;

type Story = StoryObj<Args>;

/**
 * bob's space while the toolbar's game is played, seen from the toolbar's
 * viewpoint: player-color rings and each seat's data line, the game's own
 * actions in the action bar, End for the host and Leave for a guest in row
 * 1, and no Invite while a game runs. Pressing a person opens their menu
 * against their avatar. Chess is one of the toolbar's games like the
 * others: its board comes from its own package, at one fixed mid-game
 * moment with the viewer to move.
 */
export const Screen: Story = {
  parameters: {
    spaceMatrix: {
      games: SPACE_STORY_GAMES,
      viewpoints: SPACE_STORY_VIEWPOINTS,
    } satisfies SpaceMatrix,
  },
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement);
    await expectSpaceBarActions(canvasElement, spaceStoryViewpointOf(globals));
    await expect(
      canvas.queryByRole('button', { name: 'Invite' })
    ).not.toBeInTheDocument();
  },
};
