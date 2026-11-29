import { withBundledContent } from '@libs/game-puzzle-shared-ts/bundled-content';
import {
  DefineBackButton,
  useGameChoicesName,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useScreenPlace } from '@pkgs/turn-game-client-ts/use-screen-place';
import type { PuzzleContent } from '@pkgs/turn-game-shared-ts/puzzle-content';
import { createPuzzleContentCatalog } from '@pkgs/turn-game-shared-ts/puzzle-content-catalog';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { useConfirmNavigation } from '@pkgs/ui-root-client-ts/pending-navigation';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createMemo,
  createSignal,
  Match,
  Show,
  Switch,
} from 'solid-js';
import { ContentAttemptScreen } from './content-attempt-screen';
import { ContentAuthorScreen } from './content-author-screen';
import { ContentConnectionStatus } from './content-connection-status';
import { ContentEditionScreen } from './content-edition-screen';
import {
  ContentGameProvider,
  ContentPlaceProvider,
} from './content-game-context';
import { ContentLibraryProvider } from './content-library-context';
import { ContentLibraryScreen } from './content-library-screen';
import {
  CONTENT_PLACES,
  type ContentSection,
  type ContentSubject,
  contentStageOf,
  openContentSubject,
} from './content-places';
import { contentSubscriptionPlan } from './content-subscription-plan';
import type { PuzzleContentClient } from './puzzle-content-client';
import { useContentAttempts } from './use-content-attempts';
import { useContentLibrary } from './use-content-library';
import { useContentPages } from './use-content-pages';
import { useContentSubscriptions } from './use-content-subscriptions';

/** The screens of what is open: one container per stage. */
function ContentScreen(props: { subject: ContentSubject }): JSX.Element {
  const builder = () =>
    props.subject.kind === 'builder' ? props.subject : null;
  const edition = () =>
    props.subject.kind === 'edition' ? props.subject : null;
  const attempt = () =>
    props.subject.kind === 'attempt' ? props.subject : null;
  return (
    <Switch fallback={<ContentLibraryScreen />}>
      <Match when={builder()?.documentId} keyed>
        {(id) => <ContentAuthorScreen documentId={id} />}
      </Match>
      <Match when={edition()?.revisionId} keyed>
        {(id) => (
          <ContentEditionScreen
            revisionId={id}
            packRevisionId={edition()?.packRevisionId ?? null}
          />
        )}
      </Match>
      <Match when={attempt()?.attemptId} keyed>
        {(id) => <ContentAttemptScreen attemptId={id} />}
      </Match>
    </Switch>
  );
}

/** Shipped editions are part of every device's library, offline included. */
function useGameLibrary(
  gameId: Accessor<string>,
  game: Accessor<PuzzleContent>
) {
  const stored = useContentLibrary(gameId);
  const library = createMemo(() =>
    withBundledContent(stored.library(), gameId(), game())
  );
  return { library, isLoading: stored.isLoading };
}

/** Back from the library's hub names the game's choices it returns to. */
function ContentBack(props: {
  onPress: () => void;
  atLibrary: boolean;
}): JSX.Element {
  const choices = useGameChoicesName();
  return (
    <DefineBackButton
      onPress={props.onPress}
      label={props.atLibrary ? choices() : undefined}
    />
  );
}

/**
 * What is open and the small screen shown of it. Opening something starts
 * on its home and asks first when unsaved work would be lost; Back goes one
 * place back, then to whatever it was opened from (a puzzle to its pack, a
 * playtest to its builder), and from the section's own list out of the
 * template.
 */
function useContentNavigation(
  section: Accessor<ContentSection>,
  onBack: () => void
) {
  const [trail, setTrail] = createSignal<readonly ContentSubject[]>([
    { kind: 'library' },
  ]);
  const subject = createMemo(
    (): ContentSubject => trail().at(-1) ?? { kind: 'library' }
  );
  const nav = useScreenPlace(CONTENT_PLACES, () =>
    contentStageOf(subject(), section())
  );
  const confirm = useConfirmNavigation();
  const show = (next: readonly ContentSubject[]): void =>
    confirm(() => {
      setTrail(next);
      nav.home();
    });
  const open = (next: ContentSubject): void =>
    show(openContentSubject(trail(), next));
  const back = (): void => {
    if (nav.back()) return;
    const current = trail();
    if (current.length <= 1) onBack();
    else show(current.slice(0, -1));
  };
  return { subject, place: nav.place, openPlace: nav.open, open, back };
}

/** One shared content experience for both independent and turn-based games. */
export function ContentExperience(props: {
  gameId: string;
  title: string;
  content: PuzzleContent;
  client: PuzzleContentClient;
  /** Which of the game's puzzle choices this is: play, build, or history. */
  section: ContentSection;
  onBack: () => void;
}): JSX.Element {
  const engine = useSyncEngine();
  const content = useGameLibrary(
    () => props.gameId,
    () => props.content
  );
  const play = useContentAttempts(() => props.gameId);
  const nav = useContentNavigation(
    () => props.section,
    () => props.onBack()
  );
  const pages = useContentPages(content.library, play.library, nav.subject);
  const ready = useContentSubscriptions(() =>
    contentSubscriptionPlan({
      gameId: props.gameId,
      subject: nav.subject(),
      content: content.library(),
      play: play.library(),
      pages,
    })
  );
  const started = createMemo<boolean>(
    (was) =>
      was === true ||
      ready() ||
      content.library().documents.length > 0 ||
      play.library().attempts.length > 0 ||
      !engine.status().online ||
      engine.status().lastError !== null
  );
  const fetching = () =>
    !ready() && engine.status().online && engine.status().lastError === null;
  const catalog = createMemo(() =>
    createPuzzleContentCatalog([
      { id: props.gameId, puzzleContent: props.content },
    ])
  );
  return (
    <ContentGameProvider
      value={{
        get id() {
          return props.gameId;
        },
        get title() {
          return props.title;
        },
        get content() {
          return props.content;
        },
        get client() {
          return props.client;
        },
        get catalog() {
          return catalog();
        },
        get section() {
          return props.section;
        },
        open: nav.open,
        back: nav.back,
      }}
    >
      <ContentLibraryProvider
        value={{
          content: content.library,
          play: play.library,
          isLoading: () => content.isLoading() || play.isLoading(),
          isFetching: fetching,
          pages,
        }}
      >
        <ContentPlaceProvider value={{ place: nav.place, open: nav.openPlace }}>
          <ContentBack
            onPress={nav.back}
            atLibrary={nav.subject().kind === 'library'}
          />
          <ContentConnectionStatus loading={started() && fetching()}>
            <Show
              when={started() && !content.isLoading() && !play.isLoading()}
              fallback={<LoadingState />}
            >
              <ContentScreen subject={nav.subject()} />
            </Show>
          </ContentConnectionStatus>
        </ContentPlaceProvider>
      </ContentLibraryProvider>
    </ContentGameProvider>
  );
}
