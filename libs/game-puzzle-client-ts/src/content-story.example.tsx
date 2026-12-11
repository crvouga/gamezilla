import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  PlayIcon,
  RedoIcon,
  RotateCcwIcon,
  UndoIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export function StoryStartAttempt(props: {
  continuing?: boolean;
  disabled?: boolean;
}): JSX.Element {
  return (
    <StackVertical gap="md">
      <Show when={props.continuing}>
        <Button
          title="Continue saved attempt"
          icon={PlayIcon}
          size="lg"
          fullWidth
        />
      </Show>
      <Button
        title="Start a new attempt"
        intent={props.continuing ? 'neutral' : 'primary'}
        variant={props.continuing ? 'outline' : 'solid'}
        size="lg"
        fullWidth
        disabled={props.disabled}
      />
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
