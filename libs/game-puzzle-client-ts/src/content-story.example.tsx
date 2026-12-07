import type { ContentBody } from '@libs/game-puzzle-shared-ts/content-types';
import {
  ContentPackEditorView,
  ContentPackItemRow,
} from '@libs/puzzle-pack-builder-client-ts/content-pack-editor-view';
import { PuzzleGrid } from '@pkgs/game-board-ui-client-ts/puzzle-grid';
import { TileBoard } from '@pkgs/game-board-ui-client-ts/tile-board';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  PlusIcon,
  RedoIcon,
  RotateCcwIcon,
  UndoIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';

export const COUNTING_BODY: ContentBody = {
  title: 'Count to seven',
  description: 'Reach seven exactly, one or two steps at a time.',
  difficulty: 'Easy',
  definition: 'target:7',
};

export function StoryCountingPlayer(props: {
  state: string;
  disabled?: boolean;
}): JSX.Element {
  return (
    <StackVertical gap="md">
      <P role="status">{props.state}</P>
      <Button title="Take one step" disabled={props.disabled} />
      <Button title="Take two steps" disabled={props.disabled} />
    </StackVertical>
  );
}

const TRACK_COLUMNS = 4;

export function StoryCountingPreview(props: {
  definition: string;
}): JSX.Element {
  const target = () =>
    Math.max(1, Number(/^target:(\d+)$/.exec(props.definition)?.[1] ?? 1));
  const rows = () => Math.ceil((target() + 1) / TRACK_COLUMNS);
  return (
    <TileBoard
      label={`Count from 0 to ${target()}`}
      testId="story-counting-preview"
      columns={TRACK_COLUMNS}
      rows={rows()}
      tiles={Array.from({ length: rows() * TRACK_COLUMNS }, (_, index) => ({
        terrain: index <= target() ? ('open' as const) : ('none' as const),
        marked: index === target(),
        label: String(index),
      }))}
      pieces={[{ id: 'counter', column: 0, row: 0, glyph: '0', tone: 'actor' }]}
      disabled
    />
  );
}

export function StoryCountingEditor(props: {
  target: string;
  disabled?: boolean;
}): JSX.Element {
  return (
    <TextInput
      label="Target"
      value={props.target}
      maxlength={1}
      disabled={props.disabled}
      onChangeText={() => undefined}
    />
  );
}

export function StoryDraftHistory(props: { disabled?: boolean }): JSX.Element {
  return (
    <StackHorizontal gap="sm" wrap>
      <Button
        title="Undo"
        icon={UndoIcon}
        intent="neutral"
        variant="ghost"
        size="sm"
        disabled={props.disabled}
      />
      <Button
        title="Redo"
        icon={RedoIcon}
        intent="neutral"
        variant="ghost"
        size="sm"
        disabled
      />
    </StackHorizontal>
  );
}

export function StoryPlaytest(props: {
  disabled?: boolean;
  next?: boolean;
  again?: boolean;
}): JSX.Element {
  return (
    <Button
      title={
        props.again === true && props.next !== true
          ? 'Playtest again'
          : 'Start playtest'
      }
      intent={props.next === true ? 'primary' : 'neutral'}
      variant={props.next === true ? 'solid' : 'outline'}
      size={props.next === true ? 'md' : 'sm'}
      disabled={props.disabled}
    />
  );
}

export function StoryStartAttempt(props: {
  continuing?: boolean;
  disabled?: boolean;
}): JSX.Element {
  return (
    <StackVertical gap="md">
      <Show when={props.continuing}>
        <Button title="Continue saved attempt" fullWidth />
      </Show>
      <Button
        title="Start a new attempt"
        intent={props.continuing ? 'neutral' : 'primary'}
        variant={props.continuing ? 'outline' : 'solid'}
        fullWidth
        disabled={props.disabled}
      />
    </StackVertical>
  );
}

export function StoryPackOverview(props: {
  numbered?: boolean | undefined;
}): JSX.Element {
  return (
    <StackVertical gap="lg">
      <P role="status">
        {props.numbered
          ? '3 of 12 puzzles completed'
          : '1 of 3 puzzles completed'}
      </P>
      <Button
        title={props.numbered ? 'Play Dock 04' : 'Continue Count to seven'}
        fullWidth
      />
      <Show
        when={props.numbered}
        fallback={
          <MenuSection title="Choose any puzzle">
            <MenuRow title="Count to five" value="Completed" />
            <MenuRow title="Count to seven" value="In progress" />
            <MenuRow title="Count to nine" value="Unplayed" />
          </MenuSection>
        }
      >
        <PuzzleGrid
          label="Puzzles in this pack"
          tiles={Array.from({ length: 12 }, (_, index) => ({
            key: `dock-${index + 1}`,
            number: index + 1,
            label: `Dock ${index + 1}`,
            state: index < 3 ? 'solved' : index === 3 ? 'current' : 'open',
            onPress: () => undefined,
          }))}
        />
      </Show>
    </StackVertical>
  );
}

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

function countingPreview(definition: string): JSX.Element {
  return <StoryCountingPreview definition={definition} />;
}

export function StoryPackEditor(props: { disabled?: boolean }): JSX.Element {
  return (
    <ContentPackEditorView
      readable
      count={PACK_PUZZLES.length}
      order={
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
      }
      candidates={[
        {
          id: 'revision-thirteen',
          title: 'Thirteen without overshooting',
          caption: 'Medium',
          preview: 'target:13',
        },
      ]}
      renderPreview={countingPreview}
      addDisabled={props.disabled === true}
      onAdd={() => undefined}
      create={
        <StackVertical align="start">
          <Button
            title="Create puzzle in this pack"
            intent="neutral"
            variant="outline"
            startIcon={<PlusIcon size="md" />}
            disabled={props.disabled}
          />
        </StackVertical>
      }
    />
  );
}

export function StoryAttemptControls(props: {
  disabled?: boolean;
}): JSX.Element {
  return (
    <StackHorizontal gap="sm" wrap shrink>
      <Button
        title="Undo"
        icon={UndoIcon}
        intent="neutral"
        variant="outline"
        size="sm"
        disabled={props.disabled}
      />
      <Button
        title="Redo"
        icon={RedoIcon}
        intent="neutral"
        variant="outline"
        size="sm"
        disabled
      />
      <Button
        title="Restart"
        icon={RotateCcwIcon}
        intent="neutral"
        variant="outline"
        size="sm"
        disabled={props.disabled}
      />
    </StackHorizontal>
  );
}

export function StoryKeptPositions(): JSX.Element {
  return (
    <MenuSection
      title="Saved positions"
      footer="Choose a saved position to continue. Your other positions stay kept."
    >
      <MenuRow
        title="Saved position 1"
        value="Kept"
        onClick={() => undefined}
      />
      <MenuRow title="Saved position 2" value="Current" disabled />
    </MenuSection>
  );
}
