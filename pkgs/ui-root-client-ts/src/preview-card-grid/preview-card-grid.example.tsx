import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { Badge } from '../badge/index';
import { SquareStackIcon } from '../icons';
import { PreviewThumbnail } from '../preview-thumbnail/index';
import { PreviewCard, PreviewCardGrid } from './index';

function Board(props: { id: string }): JSX.Element {
  return (
    <SquareStackIcon
      size={64}
      color="icon"
      data-testid={`example-card-board-${props.id}`}
    />
  );
}

const CARDS = [
  { id: 'a', title: 'Two crates', difficulty: 'Easy', meta: undefined },
  {
    id: 'b',
    title: 'Around the pillar and back to the door without a step wasted',
    difficulty: 'Hard',
    meta: 'Weekend pack · Solved 2 of 5',
  },
  { id: 'c', title: 'Corridor', difficulty: 'Medium', meta: undefined },
] as const;

export default function PreviewCardGridExample(): JSX.Element {
  return (
    <ExampleRoot>
      <PreviewCardGrid
        title="Continue playing"
        footer="Each attempt keeps your progress."
      >
        <For each={CARDS}>
          {(card) => (
            <PreviewCard
              picture={
                <PreviewThumbnail size="fill" stacked={card.id === 'b'}>
                  <Board id={card.id} />
                </PreviewThumbnail>
              }
              title={card.title}
              caption={<Badge intent="neutral" label={card.difficulty} />}
              meta={card.meta}
              onClick={() => undefined}
              dataSet={{ testid: `example-card-${card.id}` }}
            />
          )}
        </For>
      </PreviewCardGrid>
    </ExampleRoot>
  );
}
