import type {
  ContentKind,
  ContentRevision,
} from '@libs/game-puzzle-shared-ts/content-types';
import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { EmbeddedScreen } from '@pkgs/ui-root-client-ts/embedded-screen';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';
import type { ContentLibraryProgress } from './content-library-card';
import { ContentPlayPacksView } from './content-library-hub-view';
import {
  ContentCreationsView,
  ContentHistoryView,
  ContentLibraryPlaytestsView,
} from './content-library-list-view';
import type {
  ContentBuildPlace,
  ContentHistoryPlace,
  ContentPlayPlace,
} from './content-places';
import type { ContentCreateState } from './use-content-create';

/**
 * A puzzle definition a row's thumbnail draws (a pack's: its first
 * puzzle's); absent when there is nothing to draw yet.
 */
type ContentPreviewSource = {
  readonly preview?: string | undefined;
};

/** A shipped starter pack or a published puzzle or pack, as listed. */
export type ContentLibraryEdition = Pick<
  ContentRevision,
  'id' | 'document_id' | 'kind' | 'title' | 'description' | 'difficulty'
> &
  ContentPreviewSource & {
    /** A pack's puzzles the person has solved; absent for a puzzle. */
    readonly progress?: ContentLibraryProgress | undefined;
  };

/** One of the person's own drafts or publications. */
export type ContentLibraryDraft = ContentPreviewSource & {
  /** The document id. */
  readonly id: string;
  readonly kind: ContentKind;
  /** The working copy's title; empty shows "Untitled draft". */
  readonly title: string;
  readonly status: 'draft' | 'published' | 'withdrawn';
};

/** A saved attempt or private playtest, with the title of what it plays. */
export type ContentLibraryAttempt = ContentPreviewSource & {
  readonly id: string;
  /** Empty when the source has not reached this device. */
  readonly title: string;
  readonly completed: boolean;
  /** The difficulty its author gave the puzzle; empty when none. */
  readonly difficulty?: string | undefined;
  /** The pack it was started in, and how much of that pack is solved. */
  readonly pack?:
    | (ContentLibraryProgress & { readonly title: string })
    | undefined;
};

/** Which lists have a further page to load. */
export type ContentLibraryMore = {
  readonly owned: boolean;
  readonly attempts: boolean;
  readonly published: boolean;
};

/** A section's own small screens: play's packs, build's lists, the history. */
export type ContentLibraryPlace =
  | ContentPlayPlace
  | ContentBuildPlace
  | ContentHistoryPlace;

export type PuzzlePacksHomeScreenViewProps = {
  /** `loading` until the stored library is read. */
  readonly status: 'loading' | 'ready';
  /** The small screen shown: the section's list, or one of build's lists. */
  readonly place: ContentLibraryPlace;
  readonly onOpen: (place: ContentLibraryPlace) => void;
  /** The game's name. */
  readonly title: string;
  /** Where creating a draft from the hub stands. */
  readonly create: ContentCreateState;
  /** Set when the person may not create content; replaces the create rows. */
  readonly createDenial?: DenialView | undefined;
  /** The game has a puzzle editor, so a puzzle (not only a pack) can be made. */
  readonly canCreatePuzzle: boolean;
  readonly onCreate: (kind: ContentKind) => void;
  readonly bundledPacks: readonly ContentLibraryEdition[];
  /** Set when the person may not read their own content. */
  readonly personalDenial?: DenialView | undefined;
  readonly drafts: readonly ContentLibraryDraft[];
  readonly attempts: readonly ContentLibraryAttempt[];
  readonly playtests: readonly ContentLibraryAttempt[];
  readonly published: readonly ContentLibraryEdition[];
  readonly more: ContentLibraryMore;
  /**
   * The game's board preview for a puzzle definition, drawn small at the
   * start of each row; without it a row shows what kind of thing it is.
   */
  readonly renderPreview?: ((definition: string) => JSX.Element) | undefined;
  /** Opens a pack's grid of puzzles. */
  readonly onOpenEdition: (revisionId: string) => void;
  /** Puts the person on a published puzzle's board, saved or new. */
  readonly onPlay: (revisionId: string) => void;
  /** The published puzzle being started, while its attempt is saved. */
  readonly starting?: string | undefined;
  /** Why the last puzzle could not be started, with its retry. */
  readonly playFailure?: string | undefined;
  readonly onRetryPlay?: (() => void) | undefined;
  readonly onOpenDraft: (documentId: string) => void;
  readonly onOpenAttempt: (attemptId: string) => void;
  readonly onMoreOwned: () => void;
  readonly onMoreAttempts: () => void;
  readonly onMorePublished: () => void;
};

/** The screen's name: the choice it was opened from. */
function usePlaceTitle(props: PuzzlePacksHomeScreenViewProps): () => string {
  const { t } = useLingui();
  return () =>
    ({
      packs: t`Play puzzles`,
      creations: t`Build puzzles`,
      playtests: t`Playtests`,
      history: t`History and stats`,
    })[props.place.screen];
}

/** What each small screen is for, in one line under its name. */
function usePlaceSubtitle(props: PuzzlePacksHomeScreenViewProps): () => string {
  const { t } = useLingui();
  return () =>
    ({
      packs: t`Choose a pack, then a puzzle.`,
      creations: t`Make your own puzzles and packs.`,
      playtests: t`Practice runs of your own drafts.`,
      history: t`What you solved and what you left unfinished.`,
    })[props.place.screen];
}

/**
 * What every library screen says first: a draft that could not be created,
 * with its retry, so the refusal stays whichever list is open.
 */
function LibraryNotices(props: PuzzlePacksHomeScreenViewProps): JSX.Element {
  const { t } = useLingui();
  const failed = () =>
    props.create.status === 'failed' ? props.create : undefined;
  return (
    <>
      <Show when={props.playFailure}>
        {(message) => (
          <ErrorState
            variant="compact"
            title={t`The puzzle was not started`}
            body={message()}
            retry={{ onClick: () => props.onRetryPlay?.() }}
            dataSet={{ testid: 'content-play-failed' }}
          />
        )}
      </Show>
      <Show when={failed()}>
        {(failure) => (
          <ErrorState
            variant="compact"
            title={t`Your draft was not created`}
            body={failure().message}
            retry={{ onClick: () => props.onCreate(failure().kind) }}
            dataSet={{ testid: 'content-create-failed' }}
          />
        )}
      </Show>
    </>
  );
}

/** The one small screen `place` names. */
function LibraryPlace(props: PuzzlePacksHomeScreenViewProps): JSX.Element {
  return (
    <Switch>
      <Match when={props.place.screen === 'packs'}>
        <ContentPlayPacksView view={props} />
      </Match>
      <Match when={props.place.screen === 'creations'}>
        <ContentCreationsView view={props} />
      </Match>
      <Match when={props.place.screen === 'playtests'}>
        <ContentLibraryPlaytestsView view={props} />
      </Match>
      <Match when={props.place.screen === 'history'}>
        <ContentHistoryView view={props} />
      </Match>
    </Switch>
  );
}

/**
 * A game's puzzle sections' own lists, presentational. `packs` (Play
 * puzzles) is the named packs, the game's own first, then what others
 * published; `creations` (Build puzzles) is making a puzzle or a pack and
 * the person's drafts, with `playtests` behind it; `history` (History and
 * stats) is the person's figures, what they left unfinished and what they
 * solved. Each list loads more on its own. A draft that could not be created
 * and a puzzle that could not be started are said first. Data arrives as
 * props; `ContentLibraryScreen` reads it from the synced library.
 */
export function PuzzlePacksHomeScreenView(
  props: PuzzlePacksHomeScreenViewProps
): JSX.Element {
  const title = usePlaceTitle(props);
  const subtitle = usePlaceSubtitle(props);
  return (
    <Show when={props.status === 'ready'} fallback={<LoadingState />}>
      <Show when={props.place.screen} keyed>
        {(screen) => (
          <EmbeddedScreen
            screenId={`puzzle-packs-home-${screen}`}
            dataSet={{ testid: 'content-library', place: screen }}
            width={screen === 'packs' ? 'menu' : 'list'}
            title={title()}
            subtitle={subtitle()}
          >
            <LibraryNotices {...props} />
            <LibraryPlace {...props} />
          </EmbeddedScreen>
        )}
      </Show>
    </Show>
  );
}
