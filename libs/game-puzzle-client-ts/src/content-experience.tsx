import {
  CONTENT_PLACES,
  type ContentSection,
  type ContentSubject,
  contentStageOf,
  decodeContentTrail,
  encodeContentTrail,
  openContentSubject,
} from '@libs/puzzle-draft-client-ts/content-places';
import {
  type ContentGame,
  ContentGameProvider,
  ContentPlaceProvider,
} from '@libs/puzzle-draft-client-ts/game-context';
import { ContentLibraryProvider } from '@libs/puzzle-draft-client-ts/library-context';
import type { PuzzleContentClient } from '@libs/puzzle-draft-client-ts/puzzle-content-client';
import { useContentPages } from '@libs/puzzle-draft-client-ts/use-content-pages';
import {
  DefineBackButton,
  useGameChoicesName,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useScreenPlace } from '@pkgs/turn-game-client-ts/use-screen-place';
import type { PuzzleContent } from '@pkgs/turn-game-shared-ts/puzzle-content';
import { createPuzzleContentCatalog } from '@pkgs/turn-game-shared-ts/puzzle-content-catalog';
import { useNavigationState } from '@pkgs/ui-root-client-ts/app-router';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { useConfirmNavigation } from '@pkgs/ui-root-client-ts/pending-navigation';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, Match, Show, Switch } from 'solid-js';
import { ContentAttemptScreen } from './content-attempt-screen';
import { ContentAuthorScreen } from './content-author-screen';
import { ContentConnectionStatus } from './content-connection-status';
import { ContentEditionScreen } from './content-edition-screen';
import { ContentLibraryScreen } from './content-library-screen';
import {
  contentPreloadPlan,
  contentSubscriptionPlan,
} from './content-subscription-plan';
import { isTransientConnectionError } from './content-sync-error';
import { useContentAttempts } from './use-content-attempts';
import { useContentLibrary } from './use-content-library';
import { useContentSubscriptions } from './use-content-subscriptions';
import { useContentTrailState } from './use-content-trail-state';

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

function useContentNavigation(
  gameId: Accessor<string>,
  section: Accessor<ContentSection>,
  onBack: () => void
) {
  const trailState = useContentTrailState(gameId);
  const trail = createMemo(() =>
    decodeContentTrail(section(), trailState.value())
  );
  const setTrail = (next: readonly ContentSubject[]): void =>
    trailState.set(encodeContentTrail(section(), next));
  const subject = createMemo(
    (): ContentSubject => trail().at(-1) ?? { kind: 'library' }
  );
  const nav = useScreenPlace(
    CONTENT_PLACES,
    () => contentStageOf(subject(), section()),
    useNavigationState('puzzle-place')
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

type ContentNavigation = ReturnType<typeof useContentNavigation>;

type ContentExperienceProps = {
  gameId: string;
  title: string;
  content: PuzzleContent;
  client: PuzzleContentClient;
  /** Which of the game's puzzle choices this is: play, build, or history. */
  section: ContentSection;
  onOpenPacks?: () => void;
  onBack: () => void;
};

function contentGameValue(
  props: ContentExperienceProps,
  nav: ContentNavigation
): ContentGame {
  const catalog = createMemo(() =>
    createPuzzleContentCatalog([
      { id: props.gameId, puzzleContent: props.content },
    ])
  );
  return {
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
    openPacks: () => {
      if (props.section !== 'play' && props.onOpenPacks !== undefined)
        props.onOpenPacks();
      else nav.open({ kind: 'library' });
    },
  };
}

function useContentStart(input: {
  readonly gameId: Accessor<string>;
  readonly content: ReturnType<typeof useContentLibrary>;
  readonly play: ReturnType<typeof useContentAttempts>;
  readonly pages: ReturnType<typeof useContentPages>;
  readonly subject: Accessor<ContentSubject>;
}) {
  const { gameId, content, play, pages, subject } = input;
  const engine = useSyncEngine();
  const selection = () => ({
    gameId: gameId(),
    subject: subject(),
    content: content.library(),
    play: play.library(),
    pages,
  });
  const ready = useContentSubscriptions(() =>
    contentSubscriptionPlan(selection())
  );
  useContentSubscriptions(() => contentPreloadPlan(selection()));
  const syncError = (): string | null => {
    const error = engine.status().lastError;
    return isTransientConnectionError(error) ? null : error;
  };
  const started = createMemo<boolean>(
    (was) =>
      was === true ||
      ready() ||
      content.library().documents.length > 0 ||
      play.library().attempts.length > 0 ||
      !engine.status().online ||
      syncError() !== null
  );
  const fetching = () =>
    !ready() && engine.status().online && syncError() === null;
  return { started, fetching };
}

/** One shared content experience for both independent and turn-based games. */
export function ContentExperience(props: ContentExperienceProps): JSX.Element {
  const content = useContentLibrary(() => props.gameId);
  const play = useContentAttempts(() => props.gameId);
  const nav = useContentNavigation(
    () => props.gameId,
    () => props.section,
    () => props.onBack()
  );
  const pages = useContentPages(content.library, play.library, nav.subject);
  const { started, fetching } = useContentStart({
    gameId: () => props.gameId,
    content,
    play,
    pages,
    subject: nav.subject,
  });
  const game = contentGameValue(props, nav);
  return (
    <ContentGameProvider value={game}>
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
          <ContentConnectionStatus>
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
