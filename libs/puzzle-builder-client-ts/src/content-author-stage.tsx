import { useContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import type { useContentDraftSave } from '@libs/puzzle-draft-client-ts/use-content-draft-save';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

/** A puzzle draft's board: the game's own editor on the working copy. */
export function ContentAuthorStage(props: {
  writer: ReturnType<typeof useContentDraftSave>;
  disabled: boolean;
  /** Opens the draft's kept copies. */
  onChooseCopy: () => void;
}): JSX.Element {
  const game = useContentGame();
  return (
    <Show
      when={game.client.authoring?.Editor}
      keyed
      fallback={
        <Notice>
          <Trans>
            This game has no editor for puzzle details. Metadata and kept copies
            remain available.
          </Trans>
        </Notice>
      }
    >
      {(Editor) => (
        <Editor
          definition={props.writer.body().definition}
          disabled={props.disabled}
          onChange={(definition) =>
            props.writer.change({ ...props.writer.body(), definition })
          }
          onChooseCopy={props.onChooseCopy}
        />
      )}
    </Show>
  );
}
