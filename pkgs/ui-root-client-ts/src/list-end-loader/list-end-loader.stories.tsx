import { expect, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ListEndLoader } from './index';
import Example from './list-end-loader.example';

const meta = {
  id: 'components-feedback-listendloader',
  title: 'Molecules/ListEndLoader',
  component: ListEndLoader,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

/** More to come, the last page, and a list that loads pages as it is scrolled. */
export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};

/** Bringing the spinner near the screen loads pages until the last one, then the spinner is gone. */
export const LoadsUntilTheEnd: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('list-end-loader-paged');
    await waitFor(async () => {
      const spinner = canvas.queryByTestId('list-end-loader-paged');
      spinner?.scrollIntoView();
      await expect(spinner).toBeNull();
    });
    await expect(canvas.getByTestId('list-end-loader-more')).toBeVisible();
  },
};
