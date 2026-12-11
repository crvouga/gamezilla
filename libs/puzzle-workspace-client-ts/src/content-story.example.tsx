import type { ContentBody } from '@libs/game-puzzle-shared-ts/content-types';
import { useLeadFace } from '@libs/puzzle-publication-client-ts/use-lead-face';
import { TileBoard } from '@pkgs/game-board-ui-client-ts/tile-board';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { RedoIcon, UndoIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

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
  started?: boolean;
}): JSX.Element {
  const face = useLeadFace();
  const lead = () => props.next === true && face().fullWidth;
  return (
    <StackVertical gap="sm" width={lead() ? 'full' : 'auto'}>
      <Button
        title={
          props.again === true && props.next !== true
            ? 'Playtest again'
            : 'Start playtest'
        }
        intent={props.next === true ? 'primary' : 'neutral'}
        variant={props.next === true ? 'solid' : 'outline'}
        size={props.next === true ? face().size : 'sm'}
        fullWidth={lead()}
        disabled={props.disabled}
        dataSet={{ testid: 'content-start-playtest' }}
      />
      <Show when={props.started}>
        <Button
          title="Open playtest"
          intent="neutral"
          variant="outline"
          dataSet={{ testid: 'content-open-playtest' }}
        />
      </Show>
    </StackVertical>
  );
}
