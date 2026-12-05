import { expect, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import Example, { DropZoneExample } from './file-drop-zone.example';
import { FileDropZone } from './index';

const meta = {
  id: 'components-inputs-filedropzone',
  title: 'Molecules/FileDropZone',
  component: FileDropZone,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};

function dragFilesOver(target: Element, type: string): void {
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(new File([''], 'dragged', { type }));
  target.dispatchEvent(
    new DragEvent('dragenter', {
      bubbles: true,
      cancelable: true,
      dataTransfer,
    })
  );
}

/** Files are dragged over: the zone is outlined and says where to drop them. */
export const DraggingOver: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <DropZoneExample />,
  play: async ({ canvasElement }) => {
    const zone = within(canvasElement).getByTestId('drop-example');
    dragFilesOver(zone, 'video/mp4');
    await expect(
      await within(canvasElement).findByText('Drop to add your files')
    ).toBeVisible();
  },
};

/** Files the zone will not take are dragged over: it says so before the drop. */
export const DraggingFilesItWillNotTake: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <DropZoneExample accept={['image/*']} />,
  play: async ({ canvasElement }) => {
    const zone = within(canvasElement).getByTestId('drop-example');
    dragFilesOver(zone, 'video/mp4');
    await expect(
      await within(canvasElement).findByText('These files cannot be added')
    ).toBeVisible();
  },
};
