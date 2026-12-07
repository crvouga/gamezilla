import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import {
  ContentKindChip,
  ContentRowCaption,
  ContentStatusChip,
} from '@libs/puzzle-publication-client-ts/content-chips';
import { ContentLoadMore } from '@libs/puzzle-workspace-client-ts/content-load-more';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { BooksArt, PuzzleArt } from '@pkgs/ui-root-client-ts/illustration';
import { MetricStrip } from '@pkgs/ui-root-client-ts/metric-strip';
import { PreviewCardGrid } from '@pkgs/ui-root-client-ts/preview-card-grid';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import {
  type ContentAttemptList,
  ContentAttemptSection,
} from './content-library-attempts';
import { ContentLibraryCard } from './content-library-card';
import {
  ContentCreateRows,
  ContentPlaytestsRow,
} from './content-library-hub-view';
import type {
  ContentLibraryAttempt,
  PuzzlePacksHomeScreenViewProps,
} from './puzzle-packs-home-screen-view';

type View = PuzzlePacksHomeScreenViewProps;

function OwnedCards(props: { view: View }): JSX.Element {
  const { t } = useLingui();
  const ids = () => props.view.drafts.map((draft) => draft.id);
  return (
    <PreviewCardGrid title={<Trans>Your drafts and publications</Trans>}>
      <For each={ids()}>
        {(id) => {
          const draft = () =>
            props.view.drafts.find((entry) => entry.id === id);
          return (
            <ContentLibraryCard
              kind={draft()?.kind ?? 'puzzle'}
              title={(draft()?.title ?? '') || t`Untitled draft`}
              preview={draft()?.preview}
              renderPreview={props.view.renderPreview}
              caption={
                <ContentRowCaption>
                  <ContentStatusChip status={draft()?.status ?? 'draft'} />
                  <ContentKindChip kind={draft()?.kind ?? 'puzzle'} />
                </ContentRowCaption>
              }
              onOpen={() => props.view.onOpenDraft(id)}
              testid={`content-draft-${id}`}
            />
          );
        }}
      </For>
    </PreviewCardGrid>
  );
}

function OwnedList(props: { view: View }): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <Show
        when={props.view.drafts.length > 0}
        fallback={
          <Show when={!props.view.more.owned && !props.view.syncing}>
            <EmptyState
              icon={BooksArt}
              variant="compact"
              title={t`Nothing built yet`}
              body={t`Create a puzzle or a pack above. Drafts stay private until you publish them.`}
            />
          </Show>
        }
      >
        <OwnedCards view={props.view} />
      </Show>
      <ContentLoadMore
        page={{
          hasMore: () => props.view.more.owned,
          more: () => props.view.onMoreOwned(),
        }}
        loadedCount={props.view.drafts.length}
        syncing={props.view.syncing}
        label={t`Loading more of your drafts and publications`}
      />
    </>
  );
}

/**
 * Build: making a new puzzle or pack, then the person's drafts and
 * publications a page at a time (or why they may not read them), and their
 * playtests. A draft opens on its board.
 */
export function ContentCreationsView(props: { view: View }): JSX.Element {
  return (
    <StackVertical gap="lg" dataSet={{ testid: 'content-library-mine' }}>
      <ContentCreateRows view={props.view} />
      <Show
        when={props.view.personalDenial}
        fallback={<OwnedList view={props.view} />}
      >
        {(denial) => <DenialSurfaceView denial={denial()} variant="compact" />}
      </Show>
      <ContentPlaytestsRow view={props.view} />
    </StackVertical>
  );
}

function AttemptPage(props: {
  view: View;
  list: ContentAttemptList;
  attempts: readonly ContentLibraryAttempt[];
  empty: JSX.Element;
  testid: string;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical gap="lg" dataSet={{ testid: props.testid }}>
      <Show
        when={props.attempts.length > 0}
        fallback={
          <Show when={!props.view.more.attempts && !props.view.syncing}>
            {props.empty}
          </Show>
        }
      >
        <ContentAttemptSection
          list={props.list}
          attempts={props.attempts}
          renderPreview={props.view.renderPreview}
          onOpenAttempt={props.view.onOpenAttempt}
        />
      </Show>
      <ContentLoadMore
        page={{
          hasMore: () => props.view.more.attempts,
          more: () => props.view.onMoreAttempts(),
        }}
        loadedCount={props.attempts.length}
        syncing={props.view.syncing}
        label={t`Loading earlier attempts`}
      />
    </StackVertical>
  );
}

function attemptsDone(view: View, completed: boolean) {
  return view.attempts.filter((attempt) => attempt.completed === completed);
}

function countOf(count: number, more: boolean): string {
  return more ? `${count}+` : String(count);
}

function HistoryFigures(props: { view: View }): JSX.Element {
  const { t } = useLingui();
  const packs = () =>
    props.view.bundledPacks.filter(
      (pack) =>
        pack.progress !== undefined &&
        pack.progress.total > 0 &&
        pack.progress.completed === pack.progress.total
    ).length;
  return (
    <MetricStrip
      aria-label={t`Your puzzle figures`}
      dataSet={{ testid: 'content-history-figures' }}
      metrics={[
        {
          label: t`Solved`,
          value: countOf(
            attemptsDone(props.view, true).length,
            props.view.more.attempts
          ),
          testId: 'content-history-solved',
        },
        {
          label: t`In progress`,
          value: countOf(
            attemptsDone(props.view, false).length,
            props.view.more.attempts
          ),
          testId: 'content-history-unfinished',
        },
        {
          label: t`Packs completed`,
          value: String(packs()),
          testId: 'content-history-packs',
        },
      ]}
    />
  );
}

/**
 * History and stats: the person's figures, then what they left unfinished
 * (each row opening at the move they left it) and what they solved (each
 * to play again), a page at a time.
 */
export function ContentHistoryView(props: { view: View }): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical gap="lg" dataSet={{ testid: 'content-library-history' }}>
      <HistoryFigures view={props.view} />
      <Show
        when={props.view.attempts.length > 0}
        fallback={
          <Show when={!props.view.more.attempts && !props.view.syncing}>
            <EmptyState
              icon={PuzzleArt}
              variant="compact"
              title={t`Nothing played yet`}
              body={t`Puzzles you play wait here at the move you left them, and the ones you solve are kept.`}
            />
          </Show>
        }
      >
        <Show when={attemptsDone(props.view, false).length > 0}>
          <StackVertical dataSet={{ testid: 'content-library-continue' }}>
            <ContentAttemptSection
              list="unfinished"
              attempts={attemptsDone(props.view, false)}
              renderPreview={props.view.renderPreview}
              onOpenAttempt={props.view.onOpenAttempt}
            />
          </StackVertical>
        </Show>
        <Show when={attemptsDone(props.view, true).length > 0}>
          <StackVertical dataSet={{ testid: 'content-library-solved' }}>
            <ContentAttemptSection
              list="finished"
              attempts={attemptsDone(props.view, true)}
              renderPreview={props.view.renderPreview}
              onOpenAttempt={props.view.onOpenAttempt}
            />
          </StackVertical>
        </Show>
      </Show>
      <ContentLoadMore
        page={{
          hasMore: () => props.view.more.attempts,
          more: () => props.view.onMoreAttempts(),
        }}
        loadedCount={props.view.attempts.length}
        syncing={props.view.syncing}
        label={t`Loading earlier attempts`}
      />
    </StackVertical>
  );
}

/** `playtests`: the practice runs of the person's own drafts. */
export function ContentLibraryPlaytestsView(props: {
  view: View;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <AttemptPage
      view={props.view}
      list="playtest"
      attempts={props.view.playtests}
      testid="content-library-playtests"
      empty={
        <EmptyState
          icon={BooksArt}
          variant="compact"
          title={t`No playtests yet`}
          body={t`Start a playtest from a draft's Publish screen. Practice runs don't count toward your progress.`}
        />
      }
    />
  );
}
