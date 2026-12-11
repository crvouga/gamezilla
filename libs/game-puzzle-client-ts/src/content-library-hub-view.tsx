import type { ContentKind } from '@libs/game-puzzle-shared-ts/content-types';
import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import {
  ContentDifficultyChip,
  ContentKindChip,
  ContentRowCaption,
} from '@libs/puzzle-publication-client-ts/content-chips';
import { ContentLoadMore } from '@libs/puzzle-workspace-client-ts/content-load-more';
import { ContentThumbnail } from '@libs/puzzle-workspace-client-ts/content-thumbnail';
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
import { createMemo, For, Show } from 'solid-js';
import type { ContentLibraryProgress } from './content-library-card';
import type {
  ContentLibraryEdition,
  PuzzlePacksHomeScreenViewProps,
} from './puzzle-packs-home-screen-view';

type View = PuzzlePacksHomeScreenViewProps;

function creating(view: View): boolean {
  return view.create.status === 'creating';
}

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

function EditionDetails(props: {
  edition: ContentLibraryEdition;
  showKind?: boolean;
}): JSX.Element {
  return (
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
          {(difficulty) => <ContentDifficultyChip difficulty={difficulty()} />}
        </Show>
      </ContentRowCaption>
    </Show>
  );
}

function EditionRow(props: {
  view: View;
  edition: ContentLibraryEdition;
  testid: string;
  showKind?: boolean;
  plain?: boolean;
}): JSX.Element {
  return (
    <MenuRow
      leading={
        <Show when={props.plain !== true}>
          <ContentThumbnail
            kind={props.edition.kind}
            size="md"
            preview={props.edition.preview}
            renderPreview={props.view.renderPreview}
          />
        </Show>
      }
      title={props.edition.title}
      caption={
        <Show when={props.plain !== true}>
          <EditionDetails
            edition={props.edition}
            showKind={props.showKind === true}
          />
        </Show>
      }
      value={packValue(props.edition.progress)}
      hideChevron={props.plain === true}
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
              plain
            />
          )}
        </For>
      </MenuSection>
    </Show>
  );
}

function PublishedPacks(props: { view: View }): JSX.Element {
  const { t } = useLingui();
  const ids = () => props.view.published.map((entry) => entry.id);
  const nothingToShow = () =>
    props.view.bundledPacks.length === 0 &&
    props.view.published.length === 0 &&
    !props.view.more.published &&
    !props.view.syncing;
  return (
    <StackVertical gap="md" dataSet={{ testid: 'content-library-browse' }}>
      <Show when={props.view.published.length > 0}>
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
      <Show when={nothingToShow()}>
        <EmptyState
          icon={BooksArt}
          variant="compact"
          title={t`No published puzzles yet`}
          body={t`Puzzles and packs other people publish appear here.`}
        />
      </Show>
      <ContentLoadMore
        testId="content-more-published"
        page={{
          hasMore: () => props.view.more.published,
          more: () => props.view.onMorePublished(),
        }}
        loadedCount={props.view.published.length}
        syncing={props.view.syncing}
        label={t`Loading more puzzles and packs`}
      />
    </StackVertical>
  );
}

/**
 * Play: the named packs, the game's own first, then what other people
 * published. A pack opens its grid; a puzzle on its own opens its board.
 * Until the game's own packs are known the list waits whole, so they never
 * push down what other people published.
 */
export function ContentPlayPacksView(props: { view: View }): JSX.Element {
  const { t } = useLingui();
  const known = createMemo<boolean>(
    (was) =>
      was === true || !props.view.syncing || props.view.bundledPacks.length > 0
  );
  return (
    <StackVertical gap="lg" dataSet={{ testid: 'content-play-packs' }}>
      <Show
        when={known()}
        fallback={
          <ContentLoadMore
            testId="content-more-packs"
            page={{ hasMore: () => false, more: () => undefined }}
            loadedCount={0}
            syncing
            label={t`Loading more puzzles and packs`}
          />
        }
      >
        <StarterPacks view={props.view} />
        <PublishedPacks view={props.view} />
      </Show>
    </StackVertical>
  );
}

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
        <Show when={mine()} fallback={<PlusIcon size="md" />}>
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
