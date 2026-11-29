import type { ContentKind } from '@libs/game-puzzle-shared-ts/content-types';
import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { PlusIcon } from '@pkgs/ui-root-client-ts/icons';
import { BooksArt } from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Spinner } from '@pkgs/ui-root-client-ts/spinner';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import {
  ContentDifficultyChip,
  ContentKindChip,
  ContentRowCaption,
} from './content-chips';
import type { ContentLibraryProgress } from './content-library-card';
import { ContentLoadMore } from './content-load-more';
import { ContentThumbnail } from './content-thumbnail';
import type {
  ContentLibraryEdition,
  PuzzlePacksHomeScreenViewProps,
} from './puzzle-packs-home-screen-view';

type View = PuzzlePacksHomeScreenViewProps;

/** A draft is being made: every other row waits for it. */
function creating(view: View): boolean {
  return view.create.status === 'creating';
}

/**
 * How far along a pack is at the row's end, as solved over total (`83/150`)
 * so packs compare at a glance; a listener hears that they are solved. A
 * pack with nothing to solve, or no count yet, shows nothing.
 */
function packValue(
  progress: ContentLibraryProgress | undefined
): JSX.Element | undefined {
  return progress === undefined || progress.total === 0 ? undefined : (
    <Text variant="inherit" testId="content-pack-solved">
      {progress.completed}/{progress.total}
      <VisuallyHidden>
        {' '}
        <Trans>solved</Trans>
      </VisuallyHidden>
    </Text>
  );
}

/**
 * One named pack (or a puzzle on its own) as a row: its board, its name,
 * what it is, and how far along the person is. A pack opens its grid of
 * puzzles; a puzzle on its own goes straight to its board.
 */
function EditionRow(props: {
  view: View;
  edition: ContentLibraryEdition;
  testid: string;
  /** Others' puzzles and packs share a list: each says which it is. */
  showKind?: boolean;
}): JSX.Element {
  return (
    <MenuRow
      leading={
        <ContentThumbnail
          kind={props.edition.kind}
          size="md"
          preview={props.edition.preview}
          renderPreview={props.view.renderPreview}
        />
      }
      title={props.edition.title}
      caption={
        <Show
          when={props.showKind === true || props.edition.difficulty !== ''}
          fallback={
            <Show when={props.edition.description}>
              <Text variant="inherit">{props.edition.description}</Text>
            </Show>
          }
        >
          <ContentRowCaption description={props.edition.description}>
            <Show when={props.showKind}>
              <ContentKindChip kind={props.edition.kind} />
            </Show>
            <Show when={props.edition.difficulty}>
              {(difficulty) => (
                <ContentDifficultyChip difficulty={difficulty()} />
              )}
            </Show>
          </ContentRowCaption>
        </Show>
      }
      value={packValue(props.edition.progress)}
      disabled={
        props.view.starting !== undefined &&
        props.view.starting === props.edition.id
      }
      onClick={() =>
        props.edition.kind === 'pack'
          ? props.view.onOpenEdition(props.edition.id)
          : props.view.onPlay(props.edition.id)
      }
      dataSet={{ testid: props.testid }}
    />
  );
}

/** Packs the game ships: available to everyone, with or without a connection. */
function StarterPacks(props: { view: View }): JSX.Element {
  return (
    <Show when={props.view.bundledPacks.length > 0}>
      <MenuSection
        title={<Trans>Packs</Trans>}
        dataSet={{ testid: 'content-starter-packs' }}
      >
        <For each={props.view.bundledPacks}>
          {(pack) => (
            <EditionRow
              view={props.view}
              edition={pack}
              testid={`content-bundled-${pack.document_id}`}
            />
          )}
        </For>
      </MenuSection>
    </Show>
  );
}

/** What other people published, newest first, a page at a time. */
function PublishedPacks(props: { view: View }): JSX.Element {
  const { t } = useLingui();
  const ids = () => props.view.published.map((entry) => entry.id);
  return (
    <StackVertical gap="md" dataSet={{ testid: 'content-library-browse' }}>
      <Show
        when={props.view.published.length > 0}
        fallback={
          <Show when={!props.view.more.published}>
            <EmptyState
              icon={BooksArt}
              variant="compact"
              title={t`No published puzzles yet`}
              body={t`Puzzles and packs other people publish appear here.`}
            />
          </Show>
        }
      >
        <MenuSection title={<Trans>From other players</Trans>}>
          <For each={ids()}>
            {(id) => {
              const entry = () =>
                props.view.published.find((revision) => revision.id === id);
              return (
                <Show when={entry()}>
                  {(edition) => (
                    <EditionRow
                      view={props.view}
                      edition={edition()}
                      testid={`content-published-${id}`}
                      showKind
                    />
                  )}
                </Show>
              );
            }}
          </For>
        </MenuSection>
      </Show>
      <ContentLoadMore
        testId="content-more-published"
        page={{
          hasMore: () => props.view.more.published,
          more: () => props.view.onMorePublished(),
        }}
        label={t`Load more published puzzles and packs`}
      />
    </StackVertical>
  );
}

/**
 * Play: the named packs, the game's own first, then what other people
 * published. A pack opens its grid; a puzzle on its own opens its board.
 */
export function ContentPlayPacksView(props: { view: View }): JSX.Element {
  return (
    <StackVertical gap="lg" dataSet={{ testid: 'content-play-packs' }}>
      <StarterPacks view={props.view} />
      <PublishedPacks view={props.view} />
    </StackVertical>
  );
}

/** One "create a draft" row: a spinner while it is the one being made. */
function CreateRow(props: { view: View; kind: ContentKind }): JSX.Element {
  const { t } = useLingui();
  const mine = () =>
    props.view.create.status === 'creating' &&
    props.view.create.kind === props.kind;
  return (
    <MenuRow
      title={props.kind === 'pack' ? t`Create pack` : t`Create puzzle`}
      caption={
        props.kind === 'pack'
          ? t`A private draft of puzzles to play in a row`
          : t`A private draft on an empty board`
      }
      hideChevron
      trailing={
        <Show when={mine()} fallback={<PlusIcon size={20} color="icon" />}>
          <Spinner size="sm" label={t`Creating…`} />
        </Show>
      }
      disabled={creating(props.view)}
      onClick={() => props.view.onCreate(props.kind)}
      dataSet={{
        testid:
          props.kind === 'pack'
            ? 'content-create-pack'
            : 'content-create-puzzle',
      }}
    />
  );
}

/** Making something new: a puzzle (when the game has an editor) or a pack. */
export function ContentCreateRows(props: { view: View }): JSX.Element {
  return (
    <Show
      when={props.view.createDenial}
      fallback={
        <MenuSection
          title={<Trans>New</Trans>}
          footer={<Trans>Drafts stay private until you publish them.</Trans>}
        >
          <Show when={props.view.canCreatePuzzle}>
            <CreateRow view={props.view} kind="puzzle" />
          </Show>
          <CreateRow view={props.view} kind="pack" />
        </MenuSection>
      }
    >
      {(denial) => <DenialSurfaceView denial={denial()} variant="compact" />}
    </Show>
  );
}

/** The practice runs of the person's drafts, when there are any. */
export function ContentPlaytestsRow(props: { view: View }): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={props.view.playtests.length > 0}>
      <MenuSection>
        <MenuRow
          title={t`Playtests`}
          caption={t`Practice runs of your drafts`}
          value={String(props.view.playtests.length)}
          disabled={creating(props.view)}
          onClick={() => props.view.onOpen({ screen: 'playtests' })}
          dataSet={{ testid: 'content-library-tab-playtests' }}
        />
      </MenuSection>
    </Show>
  );
}
