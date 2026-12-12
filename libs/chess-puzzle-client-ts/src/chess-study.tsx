import { t } from '@lingui/core/macro';
import { ChessBoard } from '@pkgs/chess-board-root-client-ts/chess-board';
import { formatUci } from '@pkgs/chess-rules-shared-ts/uci';
import { GameLayout, GameScreen } from '@pkgs/game-ui-client-ts/game-screen';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type {
  GameStudyProps,
  PracticeLine,
} from '@pkgs/turn-game-shared-ts/game-presentation';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, Show, untrack } from 'solid-js';
import {
  chessBoardLookProps,
  useChessBoardLook,
} from './chess-board-preferences';
import {
  type Entry,
  MAX_PLIES,
  type StudyBook,
  sameLine,
  useStudyBook,
} from './study-book';
import { START, squares, tactics, trace } from './study-lines';
import {
  type Session,
  type StudyState,
  useStudySession,
} from './study-session';

type StudyProps = {
  readonly open: (session: Session) => void;
  readonly book: StudyBook;
  readonly deck: readonly PracticeLine[];
  readonly root: string;
};

function analysis(position: string, actions: readonly string[] = []): Session {
  return {
    practice: false,
    resume: true,
    line: { position, actions, title: t`Analysis board`, explanation: '' },
  };
}

function StudyBoard(props: { state: StudyState }): JSX.Element {
  const s = props.state;
  const look = useChessBoardLook();
  const arrows = createMemo(() => {
    const arrow = s.arrow();
    return arrow
      ? [arrow]
      : s.choices().flatMap((move) => squares(move.uci) ?? []);
  });
  return (
    <ChessBoard
      {...chessBoardLookProps(look, { animated: true, moveMs: null })}
      autoPromoteQueen={false}
      fen={s.fen()}
      fenSyncKey={s.revision()}
      orientation={s.flipped() ? 'black' : 'white'}
      interactive={s.interactive()}
      onBrowse={s.waiting() ? undefined : s.browse}
      premoves={false}
      endSound={false}
      enableUserArrows={!s.practice}
      arrows={arrows()}
      lastMove={squares(s.moves().at(-1)?.uci ?? '')}
      onMove={(move) => s.attempt(formatUci(move))}
      dataSet={{ testid: 'chess-study-board' }}
    />
  );
}

function StudyStatus(props: { state: StudyState }): JSX.Element {
  const s = props.state;
  const turn = () =>
    s.fen().split(' ')[1] === 'w' ? t`White to move` : t`Black to move`;
  const message = () => {
    if (s.feedback()) return s.feedback();
    if (s.waiting()) return t`Opponent replying…`;
    if (s.moves().length === MAX_PLIES)
      return t`Line limit reached. Step back to branch.`;
    if (s.status()) return s.status();
    return turn();
  };
  return (
    <Surface kind="well" gap="xs" padding="md" role="status" aria-live="polite">
      <P variant="bodyBold">{message()}</P>
      <P variant="caption" tone="secondary">
        {s.practice
          ? s.done()
            ? s.line.explanation
            : t`Find the continuation. Swipe right from empty space to retry.`
          : t`Tap the last move’s empty origin to undo. Swipe right to rewind or left to follow a line.`}
      </P>
      <P variant="caption" tone="secondary">
        {s.done()
          ? t`Tap the left half to retry.`
          : t`Swipe vertically from an empty square to flip.`}
      </P>
    </Surface>
  );
}

type ActiveProps = StudyProps & { readonly state: StudyState };

function DrillControls(props: ActiveProps): JSX.Element {
  const s = props.state;
  const next = () => {
    const index = props.deck.findIndex((line) => sameLine(line, s.line));
    const line = props.deck[(index + 1) % props.deck.length];
    if (line) props.open({ line, practice: true });
  };
  return (
    <StackVertical gap="sm">
      <StackHorizontal wrap gap="xs">
        <Show
          when={s.done()}
          fallback={
            <Button
              title={t`Hint`}
              disabled={s.waiting() || !!s.arrow()}
              onClick={s.reveal}
            />
          }
        >
          <Button title={t`Next tactic`} onClick={next} />
        </Show>
        <Button
          title={t`Analyze`}
          variant="outline"
          intent="neutral"
          onClick={() => {
            const path = s.path();
            if (path.actions.length)
              props.book.save({ ...path, result: 'branch' });
            props.open(analysis(path.position, path.actions));
          }}
        />
      </StackHorizontal>
    </StackVertical>
  );
}

function BranchControls(props: ActiveProps): JSX.Element {
  const s = props.state;
  const train = (reply: boolean) => {
    const path = s.path();
    const line = {
      position: reply ? (s.moves()[0]?.fen ?? path.position) : path.position,
      actions: reply ? path.actions.slice(1) : path.actions,
      title: t`My line`,
      explanation: t`You reproduced your variation.`,
    };
    props.book.save({ ...line, result: 'retry' });
    props.open({ line, practice: true });
  };
  return (
    <StackVertical gap="sm">
      <StackHorizontal wrap gap="xs">
        <Button
          size="sm"
          title={t`Practice line`}
          disabled={!s.moves().length}
          onClick={() => train(false)}
        />
        <Show when={s.moves().length >= 2}>
          <Button
            size="sm"
            variant="outline"
            title={t`Practice replies`}
            onClick={() => train(true)}
          />
        </Show>
      </StackHorizontal>
    </StackVertical>
  );
}
function BranchHistory(props: { state: StudyState }): JSX.Element {
  const s = props.state;
  return (
    <StackVertical gap="xs">
      <Show when={s.moves().length}>
        <P variant="mono">
          {s
            .moves()
            .map((move) => move.san)
            .join('  ')}
        </P>
      </Show>
      <Show when={s.choices().length}>
        <P variant="label">
          <Trans>Saved continuations</Trans>
        </P>
        <P variant="mono">
          {s
            .choices()
            .map((move) => move.san)
            .join('  ·  ')}
        </P>
      </Show>
    </StackVertical>
  );
}

function SavedRow(props: StudyProps & { entry: Entry }): JSX.Element {
  const entry = props.entry;
  const moves = trace(entry.position, entry.actions);
  const name = moves.map((m) => m.san).join(' ');
  const line = {
    ...entry,
    title: t`Saved line`,
    explanation: t`You found the saved continuation.`,
  };
  return (
    <Surface kind="well" padding="sm" gap="xs">
      <P variant="bodyBold">{name || t`Unavailable line`}</P>
      <StackHorizontal gap="xs" wrap>
        <Button
          size="sm"
          disabled={!moves.length}
          title={
            entry.result === 'branch'
              ? t`Resume`
              : entry.result === 'retry'
                ? t`Retry`
                : t`Practice again`
          }
          onClick={() =>
            props.open({
              line,
              practice: entry.result !== 'branch',
              resume: entry.result === 'branch',
            })
          }
        />
        <Button
          size="sm"
          variant="ghost"
          intent="neutral"
          title={t`Remove`}
          onClick={() => props.book.remove(entry)}
        />
      </StackHorizontal>
    </Surface>
  );
}
function PracticeSet(props: StudyProps): JSX.Element {
  const completed = () =>
    props.deck.filter((line) => props.book.result(line) === 'solved').length;
  return (
    <StackVertical gap="sm">
      <StackHorizontal gap="xs" align="center" justify="between">
        <P variant="label">
          <Trans>Practice set</Trans>
        </P>
        <P variant="caption">
          <Trans>
            {completed()} of {props.deck.length} mastered
          </Trans>
        </P>
      </StackHorizontal>
      <StackHorizontal wrap gap="xs">
        <For each={[...props.deck]}>
          {(line) => (
            <Button
              size="sm"
              intent="neutral"
              variant="outline"
              title={
                props.book.result(line) === 'solved'
                  ? t`✓ ${line.title}`
                  : props.book.result(line) === 'retry'
                    ? t`Retry · ${line.title}`
                    : line.title
              }
              onClick={() => props.open({ line, practice: true })}
            />
          )}
        </For>
      </StackHorizontal>
      <Button
        variant="outline"
        title={
          props.root === START
            ? t`Analyze from the start`
            : t`Analyze replay position`
        }
        onClick={() => props.open(analysis(props.root))}
      />
    </StackVertical>
  );
}
function Library(props: StudyProps): JSX.Element {
  const [expanded, setExpanded] = createSignal(false);
  const saved = () =>
    props.book
      .entries()
      .filter(
        (entry) =>
          entry.result === 'branch' ||
          !props.deck.some((line) => sameLine(line, entry))
      );
  const [count, setCount] = createSignal(4);
  return (
    <StackVertical gap="sm">
      <PracticeSet {...props} />{' '}
      <Show when={saved().length}>
        <Button
          variant="ghost"
          title={
            expanded()
              ? t`Hide saved lines`
              : t`Saved lines (${saved().length})`
          }
          onClick={() => setExpanded((v) => !v)}
        />
        <Show when={expanded()}>
          <For each={saved().slice(0, count())}>
            {(entry) => <SavedRow {...props} entry={entry} />}
          </For>
          <Show when={count() < saved().length}>
            <Button
              size="sm"
              title={t`Show more`}
              variant="ghost"
              onClick={() => setCount((n) => n + 4)}
            />
          </Show>
        </Show>
      </Show>
      <P variant="caption" tone="secondary">
        {props.book.persistent
          ? t`The latest 48 lines and results are saved on this device. Practice is unrated.`
          : t`Session only. Practice is unrated.`}
      </P>
    </StackVertical>
  );
}

function StudyAside(props: ActiveProps): JSX.Element {
  const s = props.state;
  return (
    <StackVertical gap="md">
      <Show when={!s.practice}>
        <BranchHistory state={s} />
      </Show>
      <Show when={s.practice && s.moves().length > 0}>
        <P variant="mono">
          {s
            .moves()
            .map((m) => m.san)
            .join('  ')}
        </P>
      </Show>
      <Library {...props} />
    </StackVertical>
  );
}

function Workspace(
  props: StudyProps & { session: Session; onExit: () => void }
): JSX.Element {
  const s = useStudySession(props.session, props.book);
  return (
    <GameScreen
      screenId="chess-study"
      title={s.line.title}
      keepTitle
      actions={
        <Button
          size="sm"
          variant="outline"
          title={t`Done`}
          onClick={props.onExit}
        />
      }
    >
      <GameLayout
        panel
        stageAlign="center"
        setup={<StudyStatus state={s} />}
        aside={
          <StackVertical gap="md">
            <Show
              when={s.practice}
              fallback={<BranchControls {...props} state={s} />}
            >
              <DrillControls {...props} state={s} />
            </Show>
            <StudyAside {...props} state={s} />
          </StackVertical>
        }
      >
        <StudyBoard state={s} />
      </GameLayout>
    </GameScreen>
  );
}

export function ChessStudy(props: GameStudyProps): JSX.Element {
  const book = useStudyBook();
  const builtIn = tactics();
  const deck = createMemo(() => [
    ...(props.exercises ?? []).filter(
      (line) =>
        line.actions.length <= MAX_PLIES &&
        trace(line.position, line.actions).length > 0
    ),
    ...builtIn,
  ]);
  const [session, setSession] = createSignal<Session>();
  const initial = (): Session => {
    const first = deck().find((line) => !builtIn.includes(line));
    if (first) return { line: first, practice: true };
    const root = props.position ?? props.exercises?.[0]?.position;
    if (root) return analysis(root);
    const line =
      deck().find((item) => book.result(item) === 'retry') ??
      deck().find((item) => !book.result(item)) ??
      deck()[0];
    return line ? { line, practice: true } : analysis(START);
  };
  return (
    <Show when={book.ready()}>
      {(_ready) => {
        const start = untrack(initial);
        return (
          <Show when={session() ?? start} keyed>
            {(current) => (
              <Workspace
                session={current}
                open={setSession}
                book={book}
                deck={deck()}
                root={props.position ?? props.exercises?.[0]?.position ?? START}
                onExit={props.onExit}
              />
            )}
          </Show>
        );
      }}
    </Show>
  );
}
