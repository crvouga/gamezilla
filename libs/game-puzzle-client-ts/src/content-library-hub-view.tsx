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
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { Grid } from '@pkgs/ui-root-client-ts/grid';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import {
  ChevronRightIcon,
  CircleCheckIcon,
  FlaskConicalIcon,
  LayoutGridIcon,
  PlayIcon,
  PlusIcon,
  SquareStackIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { BooksArt } from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { ProgressBar } from '@pkgs/ui-root-client-ts/progress-bar';
import { Spinner } from '@pkgs/ui-root-client-ts/spinner';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { Text } from '@pkgs/ui-root-client-ts/text';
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

function isComplete(progress: ContentLibraryProgress | undefined): boolean {
  return (
    progress !== undefined &&
    progress.total > 0 &&
    progress.completed >= progress.total
  );
}

function PackSolved(props: {
  progress: ContentLibraryProgress;
  size: 'sm' | 'md';
}): JSX.Element {
  const { t } = useLingui();
  const label = () =>
    t`${props.progress.completed} of ${props.progress.total} solved`;
  return (
    <StackVertical gap="xs">
      <Text
        variant="caption"
        tone="secondary"
        lines={1}
        testId={props.size === 'sm' ? 'content-pack-solved' : undefined}
      >
        {label()}
      </Text>
      <ProgressBar
        progress={props.progress.completed / props.progress.total}
        size={props.size}
        tone={isComplete(props.progress) ? 'success' : 'tint'}
        accessibleLabel={label()}
      />
    </StackVertical>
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
          <Text variant="caption" tone="secondary" lines={2}>
            {props.edition.description}
          </Text>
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

function EditionFacts(props: {
  edition: ContentLibraryEdition;
  showKind: boolean;
}): JSX.Element {
  const progress = () =>
    (props.edition.progress?.total ?? 0) > 0
      ? props.edition.progress
      : undefined;
  return (
    <StackVertical grow gap="sm">
      <StackVertical gap="xs">
        <Text variant="rowTitle" lines={2}>
          {props.edition.title}
        </Text>
        <EditionDetails edition={props.edition} showKind={props.showKind} />
      </StackVertical>
      <Show when={progress()}>
        {(solved) => <PackSolved progress={solved()} size="sm" />}
      </Show>
    </StackVertical>
  );
}

function EditionCard(props: {
  view: View;
  edition: ContentLibraryEdition;
  testid: string;
  showKind?: boolean;
}): JSX.Element {
  return (
    <Surface kind="panel">
      <Pressable
        shape="card"
        grow
        direction="horizontal"
        align="center"
        gap="md"
        padding="md"
        disabled={
          props.view.starting !== undefined &&
          props.view.starting === props.edition.id
        }
        onPress={() =>
          props.edition.kind === 'pack'
            ? props.view.onOpenEdition(props.edition.id)
            : props.view.onPlay(props.edition.id)
        }
        testId={props.testid}
      >
        <ContentThumbnail
          kind={props.edition.kind}
          size="xl"
          preview={props.edition.preview}
          renderPreview={props.view.renderPreview}
        />
        <EditionFacts
          edition={props.edition}
          showKind={props.showKind === true}
        />
        <Show
          when={isComplete(props.edition.progress)}
          fallback={<ChevronRightIcon size="md" />}
        >
          <CircleCheckIcon size="md" tone="success" bold />
        </Show>
      </Pressable>
    </Surface>
  );
}

const PACK_COLUMNS = { base: 1, md: 2 } as const;

function EditionSection(props: {
  title: JSX.Element;
  testid?: string | undefined;
  children: JSX.Element;
}): JSX.Element {
  return (
    <StackVertical gap="sm" testId={props.testid}>
      <H2 size="label">{props.title}</H2>
      <Grid columns={PACK_COLUMNS} gap="sm">
        {props.children}
      </Grid>
    </StackVertical>
  );
}

export function packToContinue(
  packs: readonly ContentLibraryEdition[]
): ContentLibraryEdition | undefined {
  const unfinished = packs.filter(
    (pack) =>
      pack.progress !== undefined &&
      pack.progress.total > 0 &&
      !isComplete(pack.progress)
  );
  return (
    unfinished.find((pack) => (pack.progress?.completed ?? 0) > 0) ??
    unfinished[0]
  );
}

function ContinuePack(props: { view: View }): JSX.Element {
  return (
    <Show
      when={
        props.view.bundledPacks.length > 1
          ? packToContinue(props.view.bundledPacks)
          : undefined
      }
    >
      {(pack) => (
        <Card dataSet={{ testid: 'content-pack-continue-card' }}>
          <StackHorizontal align="center" gap="md">
            <ContentThumbnail
              kind="pack"
              size="xl"
              preview={pack().preview}
              renderPreview={props.view.renderPreview}
            />
            <StackVertical grow gap="sm">
              <StackVertical>
                <H2 size="subtitle">{pack().title}</H2>
                <Show when={pack().description}>
                  {(description) => (
                    <Text variant="caption" tone="secondary" lines={2}>
                      {description()}
                    </Text>
                  )}
                </Show>
              </StackVertical>
              <Show when={pack().progress}>
                {(progress) => <PackSolved progress={progress()} size="md" />}
              </Show>
            </StackVertical>
          </StackHorizontal>
          <Button
            title={
              (pack().progress?.completed ?? 0) > 0 ? (
                <Trans>Continue</Trans>
              ) : (
                <Trans>Start</Trans>
              )
            }
            icon={PlayIcon}
            size="lg"
            fullWidth
            onClick={() => props.view.onOpenEdition(pack().id)}
            dataSet={{ testid: 'content-pack-continue' }}
          />
        </Card>
      )}
    </Show>
  );
}

function StarterPacks(props: { view: View }): JSX.Element {
  return (
    <Show when={props.view.bundledPacks.length > 0}>
      <EditionSection
        title={<Trans>Packs</Trans>}
        testid="content-starter-packs"
      >
        <For each={props.view.bundledPacks}>
          {(pack) => (
            <EditionCard
              view={props.view}
              edition={pack}
              testid={`content-bundled-${pack.document_id}`}
            />
          )}
        </For>
      </EditionSection>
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
        <EditionSection title={<Trans>From other players</Trans>}>
          <For each={ids()}>
            {(id) => {
              const entry = () =>
                props.view.published.find((revision) => revision.id === id);
              return (
                <Show when={entry()}>
                  {(edition) => (
                    <EditionCard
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
        </EditionSection>
      </Show>
      <Show when={nothingToShow()}>
        <EmptyState
          icon={BooksArt}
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
 * Play: the pack to go on with, the named packs, the game's own first, then
 * what other people published. A pack opens its grid; a puzzle on its own opens its board.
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
        <ContinuePack view={props.view} />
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
      leading={
        <Show
          when={props.kind === 'pack'}
          fallback={<LayoutGridIcon size="md" />}
        >
          <SquareStackIcon size="md" />
        </Show>
      }
      iconTone={props.kind === 'pack' ? 'info' : 'brand'}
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
          leading={<FlaskConicalIcon size="md" />}
          iconTone="warning"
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
