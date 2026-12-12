import { workingContentDraft } from '@libs/game-puzzle-shared-ts/content-library';
import { decodePackDefinition } from '@libs/game-puzzle-shared-ts/content-pack';
import { useContentText } from '@libs/moderation-client-ts/use-content-text';
import { ContentPreview } from '@libs/puzzle-draft-client-ts/content-preview';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { ContentStatusChip } from '@libs/puzzle-publication-client-ts/content-chips';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { ArrowLeftIcon } from '@pkgs/ui-root-client-ts/icons';
import { PuzzleArt } from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';

export type ContentPackPreviewItem = {
  readonly id: string;
  readonly title: string;
  readonly published: boolean;
  readonly available: boolean;
};

export type ContentPackPreviewed = {
  readonly title: string;
  readonly position: number;
  readonly board: JSX.Element;
};

function PackPreviewList(props: {
  items: readonly ContentPackPreviewItem[];
  onSelect: (puzzleId: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show
      when={props.items.length > 0}
      fallback={
        <EmptyState
          icon={PuzzleArt}
          title={t`This pack has no puzzles yet`}
          body={t`Open Puzzles to add a published puzzle or create a new draft.`}
        />
      }
    >
      <MenuSection
        title={<Trans>Pack preview</Trans>}
        footer={
          <Trans>
            People can choose any puzzle. Only published editions can be
            included when you publish this pack.
          </Trans>
        }
      >
        <For each={props.items}>
          {(item, index) => (
            <MenuRow
              dataSet={{ testid: `content-preview-puzzle-${item.id}` }}
              leading={
                <Text variant="label" tone="secondary" numeral>
                  {String(index() + 1)}
                </Text>
              }
              title={
                item.title ||
                (item.available ? t`Untitled draft` : t`Unavailable puzzle`)
              }
              caption={
                item.published || !item.available
                  ? undefined
                  : t`Draft, not yet in a published pack`
              }
              value={
                <ContentStatusChip
                  status={item.published ? 'published' : 'draft'}
                />
              }
              onClick={
                item.available ? () => props.onSelect(item.id) : undefined
              }
            />
          )}
        </For>
      </MenuSection>
    </Show>
  );
}

/**
 * A pack draft as a solver meets it, presentational: its puzzles in order,
 * each opening its own preview; a previewed puzzle is named with its place
 * in the pack (`Puzzle 2 of 3`) over its board.
 */
export function ContentPackPreviewView(props: {
  items: readonly ContentPackPreviewItem[];
  previewed: ContentPackPreviewed | null;
  onSelect: (puzzleId: string) => void;
  /** Returns from a previewed puzzle to the pack's list. */
  onBack: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical gap="lg" dataSet={{ testid: 'content-pack-preview' }}>
      <Show
        when={props.previewed}
        fallback={
          <PackPreviewList items={props.items} onSelect={props.onSelect} />
        }
      >
        {(puzzle) => (
          <>
            <StackVertical gap="xs">
              <P variant="caption" tone="secondary">
                {t`Puzzle ${puzzle().position} of ${props.items.length}`}
              </P>
              <H2 size="navigationTitle" testId="content-preview-puzzle-title">
                {puzzle().title || t`Untitled draft`}
              </H2>
            </StackVertical>
            {puzzle().board}
            <Button
              title={t`Back to the pack`}
              intent="neutral"
              variant="outline"
              size="lg"
              fullWidth
              startIcon={<ArrowLeftIcon size="sm" />}
              onClick={() => props.onBack()}
              dataSet={{ testid: 'content-preview-back' }}
            />
          </>
        )}
      </Show>
    </StackVertical>
  );
}

/**
 * A pack draft as a solver meets it: its puzzles in order, each opening
 * its own preview (`puzzleId`); Back returns to the list.
 */
export function ContentPackPreview(props: {
  definition: string;
  /** The puzzle previewed; `null` shows the pack's list. */
  puzzleId: string | null;
  onSelect: (puzzleId: string) => void;
  /** Returns to the pack's list. */
  onBack: () => void;
}): JSX.Element {
  const data = useContentLibraryState();
  const text = useContentText();
  const pack = createMemo(() => decodePackDefinition(props.definition));
  const entry = (id: string) => {
    const item = pack()?.items.find((value) => value.puzzleId === id);
    if (item === undefined) return null;
    const doc = data.content().documents.find((value) => value.id === id);
    const revision = data
      .content()
      .revisions.find(
        (value) => value.id === (item.revisionId ?? doc?.published_revision_id)
      );
    return revision ?? workingContentDraft(data.content(), id);
  };
  const items = createMemo((): ContentPackPreviewItem[] =>
    (pack()?.items ?? []).map((item) => ({
      id: item.puzzleId,
      title: text.title(entry(item.puzzleId) ?? undefined),
      available: entry(item.puzzleId) != null,
      published:
        data.content().documents.find((doc) => doc.id === item.puzzleId)
          ?.status === 'published',
    }))
  );
  const previewed = createMemo((): ContentPackPreviewed | null => {
    const id = props.puzzleId;
    const puzzle = id === null ? undefined : entry(id);
    if (id === null || puzzle === undefined || puzzle === null) return null;
    return {
      title: text.title(puzzle),
      position: items().findIndex((item) => item.id === id) + 1,
      board: <ContentPreview definition={puzzle.definition} />,
    };
  });
  return (
    <ContentPackPreviewView
      items={items()}
      previewed={previewed()}
      onSelect={props.onSelect}
      onBack={props.onBack}
    />
  );
}
