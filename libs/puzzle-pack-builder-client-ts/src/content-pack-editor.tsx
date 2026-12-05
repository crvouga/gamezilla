import { isBundledContent } from '@libs/game-puzzle-shared-ts/bundled-content';
import { discoverContent } from '@libs/game-puzzle-shared-ts/content-library';
import { decodePackDefinition } from '@libs/game-puzzle-shared-ts/content-pack';
import { useContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import type { PuzzleContentClient } from '@libs/puzzle-draft-client-ts/puzzle-content-client';
import type { useContentDraftSave } from '@libs/puzzle-draft-client-ts/use-content-draft-save';
import { ContentLoadMore } from '@libs/puzzle-workspace-client-ts/content-load-more';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { PlusIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createMemo, Show, untrack } from 'solid-js';
import { ContentPackEditorView } from './content-pack-editor-view';
import { ContentPackItems } from './content-pack-items';
import type { useContentPackEdit } from './use-content-pack-edit';

type PackEditorProps = {
  writer: ReturnType<typeof useContentDraftSave>;
  disabled: boolean;
  tools: ReturnType<typeof useContentPackEdit>;
  /** Asks to take a puzzle out; the builder's shell confirms first. */
  onRemove: (puzzleId: string) => void;
};

function previewRenderer(
  client: PuzzleContentClient
): ((definition: string) => JSX.Element) | undefined {
  const Preview = client.Preview;
  return Preview === undefined
    ? undefined
    : (definition: string) => <Preview definition={definition} />;
}

function PackChangeNotices(props: {
  tools: ReturnType<typeof useContentPackEdit>;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <Text role="status" variant="caption" tone="secondary">
        {props.tools.change.status() === 'success' ? t`Pack change saved` : ''}
      </Text>
      <Show when={props.tools.change.error()}>
        {(error) => (
          <ErrorState
            variant="compact"
            title={t`The pack change was not saved`}
            body={error().message}
            retry={{ onClick: props.tools.retry }}
          />
        )}
      </Show>
    </>
  );
}

export function ContentPackEditor(props: PackEditorProps): JSX.Element {
  const { t } = useLingui();
  const game = useContentGame();
  const data = useContentLibraryState();
  const tools = untrack(() => props.tools);
  const pack = createMemo(() =>
    decodePackDefinition(props.writer.body().definition)
  );
  const available = createMemo(() =>
    discoverContent(data.content(), game.id).filter(
      (entry) =>
        entry.kind === 'puzzle' &&
        !isBundledContent(entry.document_id) &&
        !pack()?.items.some((item) => item.puzzleId === entry.document_id)
    )
  );
  const ids = createMemo(
    () => pack()?.items.map((item) => item.puzzleId) ?? []
  );
  const busy = (): boolean => props.disabled || tools.change.loading();
  return (
    <ContentPackEditorView
      readable={pack() !== null}
      count={ids().length}
      order={
        <ContentPackItems
          ids={ids()}
          tools={tools}
          disabled={props.disabled}
          onRemove={(id) => props.onRemove(id)}
        />
      }
      candidates={available().map((entry) => ({
        id: entry.id,
        title: entry.title,
        caption: entry.difficulty,
        preview: entry.definition,
      }))}
      renderPreview={previewRenderer(game.client)}
      addDisabled={busy()}
      onAdd={(id) => {
        const puzzleId = available().find(
          (revision) => revision.id === id
        )?.document_id;
        if (puzzleId !== undefined) tools.execute({ kind: 'add', puzzleId });
      }}
      loadMore={
        <ContentLoadMore
          page={data.pages.published}
          loadedCount={data.pages.published.documents().length}
          label={t`Load more published puzzles`}
        />
      }
      notices={<PackChangeNotices tools={tools} />}
      create={<CreateInPack tools={tools} disabled={busy()} />}
    />
  );
}

function CreateInPack(props: {
  tools: ReturnType<typeof useContentPackEdit>;
  disabled: boolean;
}): JSX.Element {
  const { t } = useLingui();
  const game = useContentGame();
  return (
    <Show when={game.client.authoring !== undefined}>
      <StackVertical gap="sm" align="start">
        <Button
          {...props.tools.create.buttonProps}
          intent="neutral"
          variant="outline"
          startIcon={<PlusIcon size="md" />}
          dataSet={{ testid: 'content-create-in-pack' }}
          disabled={props.disabled}
        />
        <Show when={props.tools.create.error()}>
          {(error) => (
            <ErrorState
              variant="compact"
              title={t`The puzzle draft was not created`}
              body={error().message}
              retry={{
                onClick: () => {
                  void props.tools.create.run();
                },
              }}
            />
          )}
        </Show>
        <Show when={props.tools.created()}>
          {(id) => (
            <Button
              title={t`Open the new puzzle draft`}
              dataSet={{ testid: 'content-open-pack-puzzle' }}
              intent="neutral"
              variant="outline"
              onClick={() => game.open({ kind: 'builder', documentId: id() })}
            />
          )}
        </Show>
      </StackVertical>
    </Show>
  );
}
