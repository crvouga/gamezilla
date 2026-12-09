import { PuzzleGrid } from '@pkgs/game-board-ui-client-ts/puzzle-grid';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  RedoIcon,
  RotateCcwIcon,
  UndoIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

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
