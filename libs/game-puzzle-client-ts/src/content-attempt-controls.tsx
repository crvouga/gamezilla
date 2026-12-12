import { useContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  LightbulbIcon,
  RedoIcon,
  UndoIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { ContentAttemptHint } from './content-attempt-hint';
import {
  ContentAttemptRestart,
  type ContentAttemptRestartTools,
} from './content-attempt-restart';
import type { useContentAttemptChange } from './use-content-attempt-change';

const UNDO_SHORTCUTS = ['z', 'u', 'mod+z'] as const;
const REDO_SHORTCUTS = ['y', 'shift+z', 'mod+shift+z', 'mod+y'] as const;

const HINT_SHORTCUTS = ['h'] as const;

function HintButton(props: { hint: ContentAttemptHint }): JSX.Element {
  const { t } = useLingui();
  return (
    <Button
      title={t`Hint`}
      icon={LightbulbIcon}
      intent="neutral"
      variant="outline"
      size="md"
      keyHint="H"
      shortcuts={HINT_SHORTCUTS}
      aria-keyshortcuts="H"
      disabled={props.hint.disabled()}
      onClick={() => props.hint.run()}
      dataSet={{ testid: 'content-hint' }}
    />
  );
}

/** The board's own commands: undo and redo of the attempt's moves, and restart. */
export function ContentAttemptControls(props: {
  writer: ReturnType<typeof useContentAttemptChange>;
  restart: ContentAttemptRestartTools;
  progress: { complete: boolean; canUndo: boolean; canRedo: boolean } | null;
  /**
   * The puzzle itself cannot be read: no command here can help. A change
   * still being saved locks nothing: commands queue behind it.
   */
  unreadable: boolean;
  hint?: ContentAttemptHint | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const game = useContentGame();
  const locked = () => props.unreadable;
  return (
    <StackHorizontal gap="sm" wrap shrink>
      <Show when={game.content.history === 'snapshots'}>
        <Button
          title={t`Undo`}
          icon={UndoIcon}
          intent="neutral"
          variant="outline"
          size="md"
          keyHint="Z"
          shortcuts={UNDO_SHORTCUTS}
          shortcutRepeat
          aria-keyshortcuts="Z U Control+Z Meta+Z"
          disabled={locked() || !props.progress?.canUndo}
          onClick={() => props.writer.execute({ kind: 'undo' })}
          dataSet={{ testid: 'content-undo' }}
        />
        <Button
          title={t`Redo`}
          icon={RedoIcon}
          intent="neutral"
          variant="outline"
          size="md"
          keyHint="Y"
          shortcuts={REDO_SHORTCUTS}
          shortcutRepeat
          aria-keyshortcuts="Y Shift+Z Control+Shift+Z Meta+Shift+Z Control+Y Meta+Y"
          disabled={locked() || !props.progress?.canRedo}
          onClick={() => props.writer.execute({ kind: 'redo' })}
          dataSet={{ testid: 'content-redo' }}
        />
      </Show>
      <Show when={props.hint}>{(hint) => <HintButton hint={hint()} />}</Show>
      <ContentAttemptRestart tools={props.restart} disabled={locked()} />
    </StackHorizontal>
  );
}
