import { ContentStatusChip } from '@libs/puzzle-publication-client-ts/content-chips';
import { ContentThumbnail } from '@libs/puzzle-workspace-client-ts/content-thumbnail';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { Grid } from '@pkgs/ui-root-client-ts/grid';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  EllipsisIcon,
  PlusIcon,
  Trash2Icon,
} from '@pkgs/ui-root-client-ts/icons';
import { PuzzleArt, SearchArt } from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { OverflowMenuButton } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { ScrollView } from '@pkgs/ui-root-client-ts/scroll-view';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, Show } from 'solid-js';

export type ContentPackCandidate = {
  readonly id: string;
  readonly title: string;
  readonly caption: string;
  readonly preview?: string | undefined;
};

export type ContentPackItemRowProps = {
  /** The puzzle's document id. */
  readonly id: string;
  readonly title: string;
  /** What the author still has to do with it; empty when nothing. */
  readonly caption: string;
  /** Published, or still a draft: a status chip under the title. */
  readonly status?: 'published' | 'draft' | undefined;
  /** Where it comes in the pack, from 1: the row's number. */
  readonly position: number;

  readonly first: boolean;
  readonly last: boolean;
  readonly disabled: boolean;
  /** `edit` for the author's own puzzle; `view` opens its published edition. */
  readonly open: 'edit' | 'view' | null;
  readonly onOpen: () => void;
  readonly onUp: () => void;
  readonly onDown: () => void;
  readonly onRemove: () => void;
};

const MENU_DISC_SIZE = 'sm';
const MENU_WIDTH = 'md';

function PackRowMenu(props: ContentPackItemRowProps): JSX.Element {
  const { t } = useLingui();
  return (
    <OverflowMenuButton
      aria-label={t`Move or remove ${props.title}`}
      icon={EllipsisIcon}
      size={MENU_DISC_SIZE}
      width={MENU_WIDTH}
      actions={[
        {
          id: 'up',
          label: t`Move up`,
          icon: ChevronUpIcon,
          disabled: props.disabled || props.first,
          onClick: () => props.onUp(),
          dataSet: { testid: 'content-pack-up' },
        },
        {
          id: 'down',
          label: t`Move down`,
          icon: ChevronDownIcon,
          disabled: props.disabled || props.last,
          onClick: () => props.onDown(),
          endsGroup: true,
          dataSet: { testid: 'content-pack-down' },
        },
        {
          id: 'remove',
          label: t`Remove from pack`,
          icon: Trash2Icon,
          tone: 'destructive',
          disabled: props.disabled,
          onClick: () => props.onRemove(),
          dataSet: { testid: 'content-pack-remove' },
        },
      ]}
      dataSet={{ testid: 'content-pack-menu' }}
    />
  );
}

/**
 * One puzzle in the pack: its number in the pack's order leads the row,
 * the whole row opens it (to edit, or its
 * published edition), its title over what the author still has to do
 * with it, its status chip at the row's end, and beside the row a "…"
 * menu holding the rest: move it earlier or later, take it out.
 */
export function ContentPackItemRow(
  props: ContentPackItemRowProps
): JSX.Element {
  return (
    <MenuRow
      leading={
        <Text
          variant="label"
          tone="secondary"
          numeral
          testId={`content-pack-position-${props.id}`}
        >
          {String(props.position)}
        </Text>
      }
      title={props.title}
      caption={props.caption || undefined}
      trailing={
        <Show when={props.status}>
          {(status) => (
            <StackHorizontal align="center">
              <ContentStatusChip status={status()} />
            </StackHorizontal>
          )}
        </Show>
      }
      accessory={<PackRowMenu {...props} />}
      disabled={props.disabled}
      onClick={props.open === null ? undefined : () => props.onOpen()}
      dataSet={{ testid: `content-pack-item-${props.id}` }}
    />
  );
}

export type ContentPackEditorViewProps = {
  /** The working pack could be read; otherwise a kept copy is the way on. */
  readonly readable: boolean;
  /** How many puzzles the pack holds. */
  readonly count: number;
  /** One `ContentPackItemRow` per puzzle, in the pack's order. */
  readonly order: JSX.Element;
  readonly candidates: readonly ContentPackCandidate[];
  readonly addDisabled: boolean;
  readonly onAdd: (revisionId: string) => void;
  /** The game's board preview for a candidate's thumbnail. */
  readonly renderPreview?: ((definition: string) => JSX.Element) | undefined;
  readonly loadMore?: JSX.Element;
  /** Making a new puzzle draft inside the pack, and opening it. */
  readonly create?: JSX.Element;
};

function CandidateRow(
  props: Pick<
    ContentPackEditorViewProps,
    'renderPreview' | 'addDisabled' | 'onAdd'
  > & { id: string; candidate: ContentPackCandidate | undefined }
) {
  const { t } = useLingui();
  return (
    <MenuRow
      dataSet={{ testid: `content-add-puzzle-${props.id}` }}
      leading={
        <ContentThumbnail
          kind="puzzle"
          size="md"
          preview={props.candidate?.preview}
          renderPreview={props.renderPreview}
        />
      }
      title={props.candidate?.title}
      caption={props.candidate?.caption || undefined}
      aria-label={t`Add ${props.candidate?.title ?? ''} to the pack`}
      hideChevron
      trailing={<PlusIcon size="md" />}
      disabled={props.addDisabled}
      onClick={() => props.onAdd(props.id)}
    />
  );
}

function NoCandidates(props: { readonly searching: boolean }): JSX.Element {
  const { t } = useLingui();
  return (
    <EmptyState
      icon={props.searching ? SearchArt : PuzzleArt}
      variant="compact"
      title={
        props.searching
          ? t`No matching puzzles.`
          : t`No published puzzles available to add.`
      }
      body={
        props.searching
          ? t`Try another title.`
          : t`Publish a puzzle, or create one in this pack.`
      }
    />
  );
}

function Candidates(props: ContentPackEditorViewProps): JSX.Element {
  const { t } = useLingui();
  const [query, setQuery] = createSignal('');
  const visible = createMemo(() => {
    const needle = query().trim().toLowerCase();
    const matches = props.candidates.filter((entry) =>
      entry.title.toLowerCase().includes(needle)
    );
    return new Map(matches.map((entry) => [entry.id, entry]));
  });
  return (
    <StackVertical gap="sm">
      <TextInput
        label={t`Find a published puzzle`}
        type="search"
        placeholder={t`Search by title`}
        value={query()}
        onChangeText={setQuery}
      />
      <ScrollView
        maxHeight="md"
        role="region"
        aria-label={t`Published puzzles`}
        flushEdge={false}
      >
        <MenuSection>
          <Show
            when={visible().size > 0}
            fallback={<NoCandidates searching={query().trim() !== ''} />}
          >
            <For each={Array.from(visible().keys())}>
              {(id) => {
                const candidate = () => visible().get(id);
                return (
                  <CandidateRow
                    id={id}
                    candidate={candidate()}
                    renderPreview={props.renderPreview}
                    addDisabled={props.addDisabled}
                    onAdd={props.onAdd}
                  />
                );
              }}
            </For>
          </Show>
        </MenuSection>
        {props.loadMore}
      </ScrollView>
    </StackVertical>
  );
}

/**
 * The pack builder's stage, presentational: the puzzles the pack holds,
 * in order, each with its tools; then published puzzles to add and a new
 * puzzle to create inside it. Where there is room the pack's list takes a
 * board's measure and the ways to add sit beside it, so each row's tools
 * stay near its title; narrower, they follow the list. `ContentPackEditor`
 * wires it to the working pack.
 */
export function ContentPackEditorView(
  props: ContentPackEditorViewProps
): JSX.Element {
  return (
    <Grid
      columns={{ base: 1, md: 2 }}
      align="start"
      gap="lg"
      testId="content-pack-editor"
    >
      <PackOrder {...props} />
      <Show when={props.readable}>
        <StackVertical gap="md">
          {props.create}
          <Candidates {...props} />
        </StackVertical>
      </Show>
    </Grid>
  );
}

function PackOrder(props: ContentPackEditorViewProps): JSX.Element {
  return (
    <Show
      when={props.readable}
      fallback={
        <Notice tone="error">
          <Trans>
            This pack cannot be read. Choose one of its draft copies to
            continue.
          </Trans>
        </Notice>
      }
    >
      <MenuSection
        title={<Trans>Puzzles in this pack</Trans>}
        dataSet={{ testid: 'content-pack-order' }}
        footer={<Trans>Use the row menu to reorder or remove a puzzle.</Trans>}
      >
        <Show
          when={props.count > 0}
          fallback={
            <EmptyState
              icon={PuzzleArt}
              variant="compact"
              title={<Trans>No puzzles yet</Trans>}
              body={
                <Trans>Add a published puzzle or create a new draft.</Trans>
              }
            />
          }
        >
          {props.order}
        </Show>
      </MenuSection>
    </Show>
  );
}
