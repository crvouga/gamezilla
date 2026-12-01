import type { JSX } from '@solidjs/web';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { SquareStackIcon } from '../icons';
import { PreviewThumbnail } from './index';

function Board(): JSX.Element {
  return <SquareStackIcon size="2xl" />;
}

export default function PreviewThumbnailExample(): JSX.Element {
  return (
    <ExampleRoot>
      <div class="box flex-row flex-wrap items-center gap-4">
        <PreviewThumbnail size="md">
          <Board />
        </PreviewThumbnail>
        <PreviewThumbnail>
          <Board />
        </PreviewThumbnail>
        <PreviewThumbnail stacked>
          <Board />
        </PreviewThumbnail>
        <PreviewThumbnail stacked>
          <SquareStackIcon size="2xl" />
        </PreviewThumbnail>
      </div>
    </ExampleRoot>
  );
}
