import { StoryCountingPreview } from '@libs/puzzle-workspace-client-ts/content-story.example';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { PlusIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { ContentPackItemRow } from './content-pack-editor-view';

const PACK_PUZZLES = [
  {
    id: 'puzzle-count-to-five',
    title: 'Count to five',
    caption: '',
    status: 'published',
  },
  {
    id: 'puzzle-count-to-seven',
    title: 'Count to seven',
    caption: '',
    status: 'published',
  },
  {
    id: 'puzzle-count-to-nine',
    title: 'Count to nine',
    caption: 'Open it to publish it first',
    status: 'draft',
  },
] as const;

export const PACK_STORY_COUNT = PACK_PUZZLES.length;

export const PACK_STORY_CANDIDATES = [
  {
    id: 'revision-thirteen',
    title: 'Thirteen without overshooting',
    caption: 'Medium',
    preview: 'target:13',
  },
] as const;

export function renderCountingPreview(definition: string): JSX.Element {
  return <StoryCountingPreview definition={definition} />;
}

export function StoryPackOrder(props: { disabled?: boolean }): JSX.Element {
  return (
    <For each={PACK_PUZZLES}>
      {(puzzle, index) => (
        <ContentPackItemRow
          id={puzzle.id}
          position={index() + 1}
          title={puzzle.title}
          caption={puzzle.caption}
          status={puzzle.status}
          first={index() === 0}
          last={index() === PACK_PUZZLES.length - 1}
          disabled={props.disabled === true}
          open="edit"
          onOpen={() => undefined}
          onUp={() => undefined}
          onDown={() => undefined}
          onRemove={() => undefined}
        />
      )}
    </For>
  );
}

export function StoryPackCreate(props: { disabled?: boolean }): JSX.Element {
  return (
    <StackVertical align="start">
      <Button
        title="Create puzzle in this pack"
        intent="neutral"
        variant="outline"
        startIcon={<PlusIcon size="md" />}
        disabled={props.disabled}
      />
    </StackVertical>
  );
}
