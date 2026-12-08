import { ClassroomView } from '@libs/how-to-play-client-ts/tour';
import { startLesson } from '@libs/spaces-shared-ts/games';
import { createSignal, Show } from 'solid-js';
import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  GameHomeScreenView,
  type GameHomeScreenViewProps,
} from './game-home-screen-view';
import { storyGame } from './game-menu-catalog.example';
import type { GameMenuPlace } from './game-menu-places';

const meta = {
  id: 'screens-game-home-how-to-play',
  title: 'Screens/Space/Game home/How to play',
  component: GameHomeScreenView,
  tags: ['autodocs'],
  parameters: { appRouter: true, catalogLesson: true },
  argTypes: { gameId: { type: 'string', control: 'select' } },
  render: (args, context) => {
    const [place, setPlace] = createSignal<GameMenuPlace>(
      (): GameMenuPlace => ({
        screen: 'lesson',
        id: storyGame(context.loaded, { id: args.gameId }).lesson?.[0].id ?? '',
      })
    );
    return (
      <Show when={storyGame(context.loaded, { id: args.gameId })} keyed>
        {(game) => (
          <GameHomeScreenView
            gameId={game.id}
            title={game.title}
            tile={game.motif}
            subtitle={game.caption}
            lesson={game.lesson}
            cues={game.puzzleContent?.cues ?? game.presentation?.cues}
            choices={[]}
            place={place()}
            onOpen={setPlace}
            onChoose={() => undefined}
          />
        )}
      </Show>
    );
  },
} satisfies Meta<GameHomeScreenViewProps>;
export default meta;
type Story = StoryObj<{ gameId?: string }>;

export const FirstMove: Story = {};
export const PlaceAWall: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId('practice-board-action-e2')
    );
    await userEvent.click(await canvas.findByTestId('practice-next'));
    const d6 = canvas.getByTestId('practice-board-action-d6');
    const tapGap = () => {
      const lower = d6.getBoundingClientRect();
      const upper = canvas
        .getByTestId('practice-board-action-d7')
        .getBoundingClientRect();
      return userEvent.pointer({
        target: canvas.getByTestId('practice-board'),
        coords: {
          clientX: lower.left + lower.width * 0.75,
          clientY: (upper.bottom + lower.top) / 2,
        },
        keys: '[MouseLeft]',
      });
    };
    await tapGap();
    await expect(d6).toHaveAttribute('data-preview-edge-top', 'true');
    await tapGap();
    await expect(d6).toHaveAttribute('data-edge-top', 'true');
    await expect(
      canvas.getByTestId('practice-board-action-e6')
    ).toHaveAttribute('data-edge-top', 'true');
    await expect(canvas.getByTestId('practice-next')).toBeEnabled();
  },
};

function spectatingLesson(
  loaded: Record<string, unknown>,
  gameId: string | undefined
) {
  if (gameId === undefined) return undefined;
  const game = storyGame(loaded, { id: gameId });
  const lesson = game.lesson;
  const active = lesson?.[0];
  if (lesson === undefined || active === undefined) return undefined;
  return { title: game.title, lesson, activeId: active.id };
}

function spectatorRoom(lessonId: string) {
  const attempt = startLesson(lessonId, 'spectator-demo');
  return {
    board: () => attempt,
    watching: () => true,
    completed: () => false,
    choose: () => undefined,
    change: () => undefined,
    finish: () => undefined,
  };
}

export const Spectating: Story = {
  render: (args, context) => {
    const opened = spectatingLesson(context.loaded, args.gameId);
    return (
      <Show when={opened} keyed>
        {(lesson) => (
          <ClassroomView
            title={lesson.title}
            lesson={lesson.lesson}
            room={spectatorRoom(lesson.activeId)}
          />
        )}
      </Show>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('Host’s turn');
    await expect(canvas.getByText('Spectating')).toBeVisible();
    await expect(canvas.queryByTestId('practice-hint')).toBeNull();
    await expect(canvas.queryByTestId('practice-retry')).toBeNull();
    await expect(canvas.queryByTestId('practice-next')).toBeNull();
  },
};
