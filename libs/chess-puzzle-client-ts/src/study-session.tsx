import { chessPositionDraw } from '@libs/chess-rules-shared-ts/chess-rules';
import { t } from '@lingui/core/macro';
import { positionStatus } from '@pkgs/chess-rules-shared-ts/moves';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import type { PracticeLine } from '@pkgs/turn-game-shared-ts/game-presentation';
import { createMemo, createSignal, onCleanup } from 'solid-js';
import { continuations, MAX_PLIES, type StudyBook } from './study-book';
import { play, type StudyMove, squares, trace } from './study-lines';

export type Session = {
  readonly line: PracticeLine;
  readonly practice: boolean;
  readonly resume?: boolean;
};

function situation(fen: string) {
  const check = positionStatus(fen);
  if (check?.isCheckmate) return t`Checkmate`;
  if (check?.isStalemate) return t`Stalemate`;
  if (chessPositionDraw(fen)) return t`Draw`;
  if (check?.isCheck)
    return fen.split(' ')[1] === 'w' ? t`White in check` : t`Black in check`;
  return '';
}

function useLineState(session: Session, book: StudyBook) {
  const { line } = session;
  const [moves, setMoves] = createSignal<readonly StudyMove[]>(
    session.resume ? trace(line.position, line.actions) : []
  );
  const [revision, setRevision] = createSignal(0);
  const flipped = () => line.position.split(' ')[1] === 'b';
  const fen = () => moves().at(-1)?.fen ?? line.position;
  const path = () => ({
    position: line.position,
    actions: moves().map((m) => m.uci),
  });
  const choices = createMemo(() =>
    session.practice ? [] : continuations(book.entries(), path(), fen())
  );
  const replace = (next: readonly StudyMove[]) => {
    setMoves(next);
    setRevision((n) => n + 1);
  };
  const append = (move: StudyMove) => {
    const next = [...moves(), move];
    setMoves(next);
    if (!session.practice)
      book.save({
        position: line.position,
        actions: next.map((m) => m.uci),
        result: 'branch',
      });
  };
  return {
    line,
    moves,
    revision,
    fen,
    path,
    choices,
    replace,
    append,
    flipped,
  };
}

type LineState = ReturnType<typeof useLineState>;

function useReply(state: LineState) {
  const timers = useTimers();
  const [waiting, setWaiting] = createSignal(false);
  let handle: unknown;
  const cancel = () => {
    if (handle !== undefined) timers.clearTimeout(handle);
    handle = undefined;
    setWaiting(false);
  };
  onCleanup(cancel);
  const respond = (reply: StudyMove, finish: () => void) => {
    setWaiting(true);
    handle = timers.setTimeout(() => {
      handle = undefined;
      state.append(reply);
      setWaiting(false);
      finish();
    }, 480);
  };
  return { waiting, cancel, respond };
}

function useFeedback(state: LineState, book: StudyBook) {
  const [assisted, setAssisted] = createSignal(false);
  const [hint, setHint] = createSignal(false);
  const [feedback, setFeedback] = createSignal('');
  const [done, setDone] = createSignal(false);
  const answer = () => state.line.actions[state.moves().length];
  const record = (solved: boolean) =>
    book.save({ ...state.line, result: solved ? 'solved' : 'retry' });
  const finish = () => {
    setDone(true);
    setFeedback(
      assisted()
        ? t`Line complete. Try it again without help.`
        : t`Solved without help.`
    );
    record(!assisted());
  };
  const assist = () => {
    setAssisted(true);
    record(false);
  };
  const reset = () => {
    state.replace([]);
    setHint(false);
    setFeedback('');
    setAssisted(false);
    setDone(false);
  };
  const reveal = () => {
    assist();
    setHint(true);
    const next = play(state.fen(), answer() ?? '');
    if (next) setFeedback(t`Look for ${next.san}.`);
  };
  return {
    done,
    feedback,
    assist,
    finish,
    setFeedback,
    setHint,
    reset,
    reveal,
    arrow: () => (hint() ? squares(answer() ?? '') : null),
  };
}
function useDrill(state: LineState, book: StudyBook, practice: boolean) {
  const reply = useReply(state);
  const {
    done,
    feedback,
    assist,
    finish,
    setFeedback,
    setHint,
    reset,
    reveal,
    arrow,
  } = useFeedback(state, book);
  const interactive = () =>
    !reply.waiting() && !done() && state.moves().length < MAX_PLIES;
  const attempt = (action: string) => {
    if (!interactive()) return;
    const move = play(state.fen(), action);
    if (!move) return;
    if (!practice) {
      state.append(move);
      return;
    }
    const index = state.moves().length;
    const actions = state.line.actions;
    if (move.uci !== actions[index] && !move.mate) {
      state.replace(state.moves());
      assist();
      setFeedback(t`${move.san} is legal. Try another move.`);
      return;
    }
    state.append(move);
    setHint(false);
    setFeedback('');
    if (move.mate || !actions[index + 1]) {
      finish();
      return;
    }
    const next = play(move.fen, actions[index + 1] ?? '');
    if (next)
      reply.respond(next, () => {
        if (!actions[index + 2]) finish();
      });
  };
  return {
    attempt,
    done,
    feedback,
    waiting: reply.waiting,
    interactive,
    reset: () => {
      reply.cancel();
      reset();
    },
    arrow,
    reveal,
  };
}
export function useStudySession(session: Session, book: StudyBook) {
  const state = useLineState(session, book);
  const drill = useDrill(state, book, session.practice);
  return {
    ...state,
    status: createMemo(() => situation(state.fen())),
    ...drill,
    practice: session.practice,
    browse: (direction: 'back' | 'start' | 'forward' | 'end') => {
      if (direction === 'start' || (direction === 'back' && session.practice)) {
        drill.reset();
        return;
      }
      if (session.practice) return;
      if (direction === 'back') {
        state.replace(state.moves().slice(0, -1));
        return;
      }
      const next = state.choices()[0];
      if (next) drill.attempt(next.uci);
    },
  };
}

export type StudyState = ReturnType<typeof useStudySession>;
