import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import Example, {
  DIRECTION_LABELS,
  PadPlayfieldExample,
} from './direction-pad.example';
import { DirectionPad } from './index';

const meta = {
  id: 'components-inputs-directionpad',
  title: 'Molecules/DirectionPad',
  component: DirectionPad,
  tags: ['autodocs'],
  args: {
    labels: DIRECTION_LABELS,
    disabled: false,
    testId: 'direction-pad-story',
    onDirection: fn(),
  },
  argTypes: {
    labels: { control: false },
    disabled: { control: 'boolean' },
    testId: { control: false },
    onDirection: { control: false },
  },
  parameters: { controls: { include: ['disabled'] } },
} satisfies Meta<typeof DirectionPad>;
export default meta;

export const States: StoryObj = {
  tags: ['!manifest'],
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};

/** Offer directional game input on touch devices and keyboards. */
export const Interactive: StoryObj<typeof meta> = {};

/**
 * A rider that cannot steer now keeps its pad's room with nothing in it,
 * so the arena above never moves: no button shows, steers or is announced.
 */
export const Concealed: StoryObj<typeof meta> = {
  args: { concealed: true, disabled: true },
  play: async ({ args, canvasElement }) => {
    const pad = within(canvasElement).getByTestId('direction-pad-story');
    await expect(pad).toHaveAttribute('aria-hidden', 'true');
    await expect(pad.getBoundingClientRect().height).toBeGreaterThan(0);
    await expect(
      within(canvasElement).getByTestId('direction-pad-story-up')
    ).toBeDisabled();
    await expect(args.onDirection).not.toHaveBeenCalled();
  },
};

/** Send one direction per activation, including touch events that also generate a click. */
export const Activate: StoryObj<typeof meta> = {
  play: async ({ canvasElement, args, step }) => {
    const canvas = within(canvasElement);
    await step(
      'A touch press steers once, including its generated click',
      async () => {
        const up = canvas.getByRole('button', { name: 'Steer up' });
        await userEvent.pointer([
          { target: up, keys: '[TouchA>]' },
          { target: up, keys: '[/TouchA]' },
        ]);
        await expect(args.onDirection).toHaveBeenCalledTimes(1);
        await expect(args.onDirection).toHaveBeenLastCalledWith('up', false);
      }
    );
    await step('Keyboard activation steers once', async () => {
      canvas.getByRole('button', { name: 'Steer right' }).focus();
      await userEvent.keyboard('{Enter}');
      await expect(args.onDirection).toHaveBeenCalledTimes(2);
      await expect(args.onDirection).toHaveBeenLastCalledWith('right', false);
    });
  },
};

/**
 * The thumb pad: square buttons that fill the width they are given up to
 * 272px, holding to repeat, with the keyboard's keys named under it where a
 * keyboard is likely.
 */
export const Large: StoryObj<typeof meta> = {
  args: {
    size: 'xl',
    layout: 'arrows',
    repeat: true,
    keyHintLabel: 'Move',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const heading of ['up', 'left', 'down', 'right']) {
      const box = canvas
        .getByTestId(`direction-pad-story-${heading}`)
        .getBoundingClientRect();
      await expect(box.width).toBeGreaterThanOrEqual(56);
      await expect(box.height).toBeGreaterThanOrEqual(56);
      await expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    }
  },
};

/**
 * A board with its thumb pad: the board fills its box, square tiles
 * centred; the pad sits under it in a narrow room and beside it in a wide
 * one.
 */
export const BoardWithPad: StoryObj = {
  tags: ['!manifest'],
  parameters: { controls: { disable: true } },
  render: () => <PadPlayfieldExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const board = canvas
      .getByTestId('pad-playfield-example-board')
      .getBoundingClientRect();
    const pad = canvas
      .getByTestId('pad-playfield-example-pad')
      .getBoundingClientRect();
    await expect(board.width).toBeGreaterThan(0);
    await expect(board.width / board.height).toBeCloseTo(7 / 5, 1);
    await expect(
      pad.left >= board.right - 1 || pad.top >= board.bottom - 1
    ).toBe(true);
  },
};
