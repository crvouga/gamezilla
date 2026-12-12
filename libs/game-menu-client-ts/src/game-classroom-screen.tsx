import { useMyId } from '@libs/auth-client-ts/use-current-user';
import {
  completeGameLesson,
  type GameLessonCompletionRow,
} from '@libs/game-session-sub-shared-ts/lesson-completions';
import type {
  Classroom,
  ClassroomProgress,
} from '@libs/how-to-play-client-ts/classroom';
import type { GameLesson } from '@libs/how-to-play-client-ts/lesson';
import { ClassroomView } from '@libs/how-to-play-client-ts/tour';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import { DefineBackButton } from '@libs/spaces-client-ts/spaces-nav-context';
import { useSpaceCan } from '@libs/spaces-client-ts/use-space-can';
import {
  useSpaceRoomDispatch,
  useSpaceRoomSelector,
} from '@libs/spaces-client-ts/use-space-room-selector';
import {
  ChangeLesson,
  ChooseLesson,
  ClassroomBoard,
  type LessonChange,
} from '@libs/spaces-shared-ts/games';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { createSpeak } from '@pkgs/tts-root-client-ts/solid';
import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import type { GameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, createSignal } from 'solid-js';

export function useMyLessonProgress(
  gameId: Accessor<string>
): ClassroomProgress {
  const myId = useMyId();
  const mutations = useMutationClient();
  const query = createQuery(
    () =>
      sql<GameLessonCompletionRow>`SELECT * FROM game_lesson_completions WHERE owner_id = ${myId()} AND game_id = ${gameId()} AND deleted_at IS NULL`
  );
  const [optimistic, setOptimistic] = createSignal<ReadonlySet<string>>(() => {
    gameId();
    myId();
    return new Set<string>();
  });
  const [failed, setFailed] = createSignal<ReadonlySet<string>>(() => {
    gameId();
    myId();
    return new Set<string>();
  });
  const ready = () => !query.isLoading();
  const saved = createMemo(() => {
    if (!ready()) return new Set<string>();
    return new Set(query.rows().map((row) => row.lesson_id));
  });
  const completed = (lessonId: string): boolean =>
    saved().has(lessonId) || optimistic().has(lessonId);
  const finish = (lessonId: string): void => {
    const game = gameId();
    const actor = myId();
    if (saved().has(lessonId)) return;
    const reportFailure = () => {
      if (game !== gameId() || actor !== myId()) return;
      setOptimistic(
        (prev) => new Set([...prev].filter((id) => id !== lessonId))
      );
      setFailed((prev) => new Set(prev).add(lessonId));
    };
    setOptimistic((prev) => new Set(prev).add(lessonId));
    setFailed((prev) => {
      if (!prev.has(lessonId)) return prev;
      const next = new Set(prev);
      next.delete(lessonId);
      return next;
    });
    void mutations
      .mutate(completeGameLesson, { game, lesson: lessonId })
      .then((result) => {
        if (!result.ok) reportFailure();
      })
      .catch(reportFailure);
  };
  return {
    completed,
    finish,
    saveFailed: (id) => failed().has(id),
    ready,
  };
}

function useSharedClassroom(props: {
  readonly gameId: string;
  readonly lesson: GameLesson;
}): Classroom {
  const spaceId = useSpaceRoomSessionId();
  const leads = useSpaceCan(
    () => spaceId() ?? '',
    PERMISSION.spacesLeadClassroom
  );
  const board = useSpaceRoomSelector(ClassroomBoard.from);
  const dispatch = useSpaceRoomDispatch();
  const progress = useMyLessonProgress(() => props.gameId);
  const watching = () => !leads();
  const choose = (lesson: string | null): void => {
    if (watching()) return;
    dispatch(
      ChooseLesson({
        game: props.gameId,
        lesson,
        run: board()?.run ?? null,
      })
    );
  };
  const change = (lessonChange: LessonChange): void => {
    if (watching()) return;
    const active = board();
    if (!active) return;
    dispatch(
      ChangeLesson({
        game: props.gameId,
        run: active.run,
        after: active.moves.length,
        change: lessonChange,
      })
    );
  };
  return {
    board,
    watching,
    choose,
    change,
    completed: progress.completed,
    finish: (lessonId) => {
      if (!watching()) progress.finish(lessonId);
    },
    saveFailed: progress.saveFailed,
    ready: progress.ready,
  };
}

function lessonOpen(
  lesson: GameLesson,
  active: { readonly lesson: string } | null
): boolean {
  return active !== null && lesson.some((step) => step.id === active.lesson);
}

export function GameClassroomScreen(props: {
  readonly gameId: string;
  readonly title: string;
  readonly lesson: GameLesson;
  readonly cues?: GameCues | undefined;
  readonly onBack: () => void;
  readonly onBackFromBoard: (personal: boolean) => void;
}): JSX.Element {
  const { t } = useLingui();
  const cuePort = useGameCuePort();
  const room = useSharedClassroom(props);
  const inLesson = () => lessonOpen(props.lesson, room.board());
  return (
    <>
      <DefineBackButton
        onPress={() => {
          if (room.watching()) props.onBackFromBoard(true);
          else if (inLesson()) room.choose(null);
          else props.onBack();
        }}
        label={!room.watching() && inLesson() ? t`Syllabus` : props.title}
      />
      <ClassroomView
        title={props.title}
        lesson={props.lesson}
        speaker={createSpeak}
        cues={props.cues}
        onCue={cuePort.play}
        room={room}
      />
    </>
  );
}
