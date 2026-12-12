import {
  projectAttemptHistory,
  projectAttemptPosition,
} from '@libs/game-puzzle-shared-ts/attempt-library';
import type { ContentAttempt } from '@libs/game-puzzle-shared-ts/attempt-types';
import type {
  ContentDraft,
  ContentRevision,
} from '@libs/game-puzzle-shared-ts/content-types';
import { useContentText } from '@libs/moderation-client-ts/use-content-text';
import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { contentPlaceOf } from '@libs/puzzle-draft-client-ts/content-places';
import {
  useContentGame,
  useContentPlace,
} from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { useDeniedView } from '@libs/puzzle-draft-client-ts/use-denied-view';
import { useHasSpaceRoomSession } from '@libs/spaces-client-ts/space-room-context';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { dynamic, type JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { ContentAttemptControls } from './content-attempt-controls';
import { useContentAttemptHint } from './content-attempt-hint';
import {
  ContentAttemptNext,
  ContentAttemptNextButton,
  useNextPuzzle,
  usePackCompleted,
} from './content-attempt-next';
import {
  ContentAttemptReplay,
  ContentAttemptRestartConfirm,
  useContentAttemptRestart,
} from './content-attempt-restart';
import {
  attemptFigures,
  packPlace,
  readable,
  savedCompletion,
  summaryOf,
} from './content-attempt-standing';
import { contentAttemptStatus } from './content-attempt-status';
import {
  ContentKeptPositions,
  ContentPositionConfirm,
  useContentPositionChoice,
} from './content-kept-positions';
import { isTransientConnectionError } from './content-sync-error';
import {
  type ContentAttemptStatus,
  PuzzlePackStageScreenView,
} from './puzzle-pack-stage-screen-view';
import { puzzlePlayContext } from './puzzle-play-context';
import { useContentAttemptChange } from './use-content-attempt-change';
import {
  createPlayedAction,
  useContentAttemptCues,
} from './use-content-attempt-cues';
import { usePuzzlePathPreview } from './use-puzzle-path-preview';

type ShownPosition = {
  readonly positionId: string;
  readonly attemptId: string;
  readonly standing: ReturnType<typeof projectAttemptPosition>;
  readonly read: boolean;
};

function resolveShownPosition(args: {
  attemptId: string;
  definition: string;
  currentPositionId: string;
  expected: ReturnType<ReturnType<typeof useContentAttemptChange>['expected']>;
  game: ReturnType<typeof useContentGame>;
  data: ReturnType<typeof useContentLibraryState>;
  previous: ShownPosition | undefined;
}): ShownPosition {
  if (args.expected !== null)
    return {
      positionId: args.expected.positionId,
      attemptId: args.attemptId,
      read: true,
      standing: projectAttemptHistory({
        history: args.expected.history,
        definition: args.definition,
        game: args.game.content,
      }),
    };
  const saved = args.data
    .play()
    .positions.find((entry) => entry.id === args.currentPositionId);
  if (saved === undefined)
    return args.previous?.attemptId === args.attemptId
      ? args.previous
      : {
          attemptId: args.attemptId,
          positionId: args.currentPositionId,
          read: false,
          standing: null,
        };
  return {
    positionId: saved.id,
    attemptId: args.attemptId,
    read: true,
    standing: projectAttemptPosition({
      position: saved,
      definition: args.definition,
      game: args.game.content,
    }),
  };
}

type AttemptSource = ContentDraft | ContentRevision;

function useAttemptStanding(props: {
  attempt: ContentAttempt;
  source: AttemptSource;
}) {
  const game = useContentGame();
  const data = useContentLibraryState();
  const writer = useContentAttemptChange(
    () => props.attempt,
    () => props.source.definition
  );
  const rulesChanged = () =>
    props.attempt.rules_version !== game.content.rulesVersion;
  const unreadable = createMemo(() => !readable(game, props.source));
  const shown = createMemo<ShownPosition>((previous) =>
    resolveShownPosition({
      attemptId: props.attempt.id,
      definition: props.source.definition,
      currentPositionId: props.attempt.current_position_id,
      expected: writer.expected(),
      game,
      data,
      previous,
    })
  );
  const progress = () => shown().standing;
  const read = () => shown().read;
  const figures = createMemo(() =>
    attemptFigures(game, props.source.definition, progress()?.state)
  );
  const next = useNextPuzzle(
    () => props.attempt,
    () => progress()?.complete ?? false
  );
  const packComplete = usePackCompleted(
    () => props.attempt,
    () => progress()?.complete ?? false
  );
  return {
    writer,
    rulesChanged,
    unreadable,
    progress,
    positionId: () => shown().positionId,
    read,
    figures,
    next,
    packComplete,
  };
}

function useAttemptPlay(
  props: { attempt: ContentAttempt; source: AttemptSource },
  standing: Pick<
    ReturnType<typeof useAttemptStanding>,
    'writer' | 'read' | 'progress' | 'packComplete'
  >
): (action: string) => void {
  const game = useContentGame();
  const played = createPlayedAction();
  useContentAttemptCues({
    shown: () => ({
      attemptId: props.attempt.id,
      definition: props.source.definition,
      read: standing.read(),
      state: standing.progress()?.state,
      complete: standing.progress()?.complete ?? false,
      packComplete: standing.packComplete(),
    }),
    played,
    cues: game.client.cues,
  });
  return (action) => {
    played.note(action);
    standing.writer.execute({ kind: 'play', action });
  };
}

function AttemptSupport(props: {
  attempt: ContentAttempt;
  source: AttemptSource;
  state: string | undefined;
  disabled: boolean;
  onAction: (action: string) => void;
}): JSX.Element {
  const game = useContentGame();
  const Support = dynamic(() => game.client.Support);
  return (
    <Show when={props.state}>
      {(state) => (
        <Support
          definition={props.source.definition}
          state={state()}
          disabled={props.disabled}
          onAction={props.onAction}
          context={puzzlePlayContext(props.attempt)}
        />
      )}
    </Show>
  );
}

function AttemptConfirms(props: {
  restart: ReturnType<typeof useContentAttemptRestart>;
  position: ReturnType<typeof useContentPositionChoice>;
}): JSX.Element {
  return (
    <>
      <ContentAttemptRestartConfirm tools={props.restart} />
      <ContentPositionConfirm choice={props.position} />
    </>
  );
}

function AttemptPlayer(props: {
  attempt: ContentAttempt;
  source: AttemptSource;
  positionId: string;
  state: string | undefined;
  disabled: boolean;
  onAction: (action: string) => void;
}): JSX.Element {
  const game = useContentGame();
  const hasSpace = useHasSpaceRoomSession();
  const pathPreview =
    hasSpace && game.client.livePathPreview
      ? usePuzzlePathPreview(() => ({
          attemptId: props.attempt.id,
          positionId: props.positionId,
        }))
      : undefined;
  const Player = dynamic(() => game.client.Player);
  return (
    <Show when={props.state}>
      {(state) => (
        <Player
          definition={props.source.definition}
          state={state()}
          disabled={props.disabled}
          onAction={props.onAction}
          context={puzzlePlayContext(props.attempt)}
          pathPreview={pathPreview}
        />
      )}
    </Show>
  );
}

type AttemptSlots = {
  readonly player: JSX.Element;
  readonly support: JSX.Element;
  readonly wayOn: JSX.Element;
  readonly replay: JSX.Element;
  readonly controls: JSX.Element;
  readonly keptPositions: JSX.Element;
  readonly confirms: JSX.Element;
};

type AttemptSlotInput = {
  readonly attempt: ContentAttempt;
  readonly source: AttemptSource;
  readonly writer: ReturnType<typeof useAttemptStanding>['writer'];
  readonly progress: ReturnType<typeof useAttemptStanding>['progress'];
  readonly positionId: () => string;
  readonly rulesChanged: ReturnType<typeof useAttemptStanding>['rulesChanged'];
  readonly unreadable: ReturnType<typeof useAttemptStanding>['unreadable'];
  readonly restart: ReturnType<typeof useContentAttemptRestart>;
  readonly position: ReturnType<typeof useContentPositionChoice>;
  readonly play: (action: string) => void;
  readonly hint: ReturnType<typeof useContentAttemptHint>;
};

function attemptPlaySlots(
  input: AttemptSlotInput
): Pick<AttemptSlots, 'player' | 'support' | 'wayOn' | 'replay'> {
  return {
    get player() {
      return (
        <AttemptPlayer
          attempt={input.attempt}
          positionId={input.positionId()}
          source={input.source}
          state={input.progress()?.state}
          disabled={input.rulesChanged()}
          onAction={input.play}
        />
      );
    },
    get support() {
      return (
        <AttemptSupport
          attempt={input.attempt}
          source={input.source}
          state={input.progress()?.state}
          disabled={input.rulesChanged()}
          onAction={input.play}
        />
      );
    },
    get wayOn() {
      return (
        <ContentAttemptNext
          attempt={input.attempt}
          complete={input.progress()?.complete ?? false}
        />
      );
    },
    get replay() {
      return <ContentAttemptReplay tools={input.restart} />;
    },
  };
}

function attemptControlSlots(
  input: AttemptSlotInput
): Pick<AttemptSlots, 'controls' | 'keptPositions' | 'confirms'> {
  return {
    get controls() {
      return (
        <ContentAttemptControls
          writer={input.writer}
          restart={input.restart}
          progress={input.rulesChanged() ? null : input.progress()}
          unreadable={input.unreadable()}
          hint={input.hint}
        />
      );
    },
    get keptPositions() {
      return (
        <ContentKeptPositions
          attempt={input.attempt}
          disabled={input.writer.pending()}
          onSelect={input.position.select}
        />
      );
    },
    get confirms() {
      return (
        <AttemptConfirms restart={input.restart} position={input.position} />
      );
    },
  };
}

function AttemptBody(props: {
  attempt: ContentAttempt;
  source: AttemptSource;
}): JSX.Element {
  const text = useContentText();
  const game = useContentGame();
  const nav = useContentPlace();
  const data = useContentLibraryState();
  const restart = useContentAttemptRestart(() => props.attempt);
  const position = useContentPositionChoice(() => props.attempt);
  const standing = useAttemptStanding(props);
  const play = useAttemptPlay(props, standing);
  const hint = useContentAttemptHint({
    definition: () => props.source.definition,
    standing,
    play,
  });
  const slots: AttemptSlotInput = {
    get attempt() {
      return props.attempt;
    },
    get source() {
      return props.source;
    },
    ...standing,
    restart,
    position,
    play,
    hint,
  };
  return (
    <PuzzlePackStageScreenView
      status="ready"
      place={contentPlaceOf('attempt', nav.place())}
      onOpen={nav.open}
      figures={standing.figures()}
      figuresPlacement={game.client.frame.figuresPlacement}
      attempt={summaryOf(props.attempt, props.source, text)}
      pack={packPlace(props.attempt, data, text)}
      playtest={props.attempt.mode === 'playtest'}
      saving={standing.writer.pending()}
      changeError={standing.writer.error()}
      complete={standing.progress()?.complete ?? false}
      packComplete={standing.packComplete()}
      solvedBefore={savedCompletion(data, props.attempt)}
      rulesChanged={standing.rulesChanged()}
      unopenable={standing.read() && standing.progress() === null}
      unreadable={standing.unreadable()}
      next={
        standing.next() !== null ? (
          <ContentAttemptNextButton attempt={props.attempt} complete />
        ) : undefined
      }
      {...attemptPlaySlots(slots)}
      {...attemptControlSlots(slots)}
      onRetryChange={standing.writer.retry}
      onNextPack={game.openPacks}
      onReturnToLibrary={() => game.open({ kind: 'library' })}
    />
  );
}

function AttemptUnavailable(props: {
  attemptId: string;
  attempt: ContentAttempt | undefined;
  status: ContentAttemptStatus;
  denial: DenialView | undefined;
  game: ReturnType<typeof useContentGame>;
  nav: ReturnType<typeof useContentPlace>;
}): JSX.Element {
  const text = useContentText();
  return (
    <PuzzlePackStageScreenView
      status={props.status}
      denial={props.denial}
      place={contentPlaceOf('attempt', props.nav.place())}
      onOpen={props.nav.open}
      attempt={summaryOf(
        props.attempt ?? {
          id: props.attemptId,
          source_id: '',
          pack_revision_id: null,
        },
        undefined,
        text
      )}
      playtest={props.attempt?.mode === 'playtest'}
      saving={false}
      changeError={null}
      complete={false}
      rulesChanged={false}
      unopenable={false}
      onRetryChange={() => undefined}
      onReturnToLibrary={() => props.game.open({ kind: 'library' })}
    />
  );
}

function attemptSourceOf(
  data: ReturnType<typeof useContentLibraryState>,
  attempt: ContentAttempt | undefined
): AttemptSource | undefined {
  return attempt?.mode === 'playtest'
    ? data.content().drafts.find((entry) => entry.id === attempt.source_id)
    : data.content().revisions.find((entry) => entry.id === attempt?.source_id);
}

/** `PuzzlePackStageScreenView` wired to the attempt library and permissions. */
export function ContentAttemptScreen(props: {
  attemptId: string;
}): JSX.Element {
  const engine = useSyncEngine();
  const game = useContentGame();
  const nav = useContentPlace();
  const data = useContentLibraryState();
  const attempt = createMemo(() =>
    data.play().attempts.find((entry) => entry.id === props.attemptId)
  );
  const source = createMemo(() => attemptSourceOf(data, attempt()));
  const decision = useDecision(PERMISSION.puzzlesEditAttempt, () => ({
    puzzlePlayerId: attempt()?.owner_id ?? '',
  }));
  const denial = useDeniedView({
    get decision() {
      return attempt() === undefined ? null : decision();
    },
  });
  const bodyInput = createMemo(() => {
    const current = attempt();
    const played = source();
    if (denial() !== undefined) return null;
    return current === undefined || played === undefined
      ? null
      : { attempt: current, source: played };
  });
  const status = (): ContentAttemptStatus =>
    contentAttemptStatus({
      attemptOnDevice: attempt() !== undefined,
      sourceOnDevice: source() !== undefined,
      fetching: data.isFetching(),
      online: engine.status().online,
      connectionInterrupted: isTransientConnectionError(
        engine.status().lastError
      ),
    });
  return (
    <Show
      when={bodyInput()}
      fallback={
        <AttemptUnavailable
          attemptId={props.attemptId}
          attempt={attempt()}
          status={status()}
          denial={denial()}
          game={game}
          nav={nav}
        />
      }
    >
      {(input) => (
        <AttemptBody attempt={input().attempt} source={input().source} />
      )}
    </Show>
  );
}
