import {
  StoryPackActions,
  StoryPackAttempt,
  type StoryPackPuzzle,
} from '@libs/game-puzzle-client-ts/content-attempt-story.example';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  RedoIcon,
  RotateCcwIcon,
  UndoIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Show, untrack } from 'solid-js';
import { SokobanPlayerView } from './sokoban-player';
import { sokobanPuzzleFrame } from './sokoban-puzzle-frame';

function StoryWayOn(props: {
  opened: string;
  nextTitle: string;
  complete: boolean;
  onOpen: (destination: string) => void;
}): JSX.Element {
  return (
    <>
      <VisuallyHidden testId="story-way-on-opened">
        {props.opened}
      </VisuallyHidden>
      <StoryPackActions
        next={
          props.complete
            ? {
                title: props.nextTitle,
                open: () => props.onOpen(props.nextTitle),
              }
            : undefined
        }
        onOverview={() => props.onOpen('Pack overview')}
      />
    </>
  );
}

const STORY_UNDO_SHORTCUTS = ['z', 'u', 'mod+z'] as const;
const STORY_REDO_SHORTCUTS = ['y', 'shift+z', 'mod+shift+z', 'mod+y'] as const;
const STORY_RESTART_SHORTCUTS = ['r'] as const;

function StoryControls(props: {
  disabled: boolean;
  readable: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onRestart: () => void;
}) {
  return (
    <StackHorizontal gap="sm" wrap shrink>
      <Show when={props.readable}>
        <Button
          title="Undo"
          icon={UndoIcon}
          intent="neutral"
          variant="outline"
          size="sm"
          keyHint="Z"
          shortcuts={STORY_UNDO_SHORTCUTS}
          shortcutRepeat
          disabled={props.disabled || !props.canUndo}
          onClick={props.onUndo}
        />
        <Button
          title="Redo"
          icon={RedoIcon}
          intent="neutral"
          variant="outline"
          size="sm"
          keyHint="Y"
          shortcuts={STORY_REDO_SHORTCUTS}
          shortcutRepeat
          disabled={props.disabled || !props.canRedo}
          onClick={props.onRedo}
        />
        <Button
          title="Restart"
          icon={RotateCcwIcon}
          intent="neutral"
          variant="outline"
          size="sm"
          keyHint="R"
          shortcuts={STORY_RESTART_SHORTCUTS}
          disabled={props.disabled}
          onClick={props.onRestart}
        />
      </Show>
    </StackHorizontal>
  );
}

const TWO_CRATES_PUZZLE = {
  title: 'Two crates',
  difficulty: 'Easy',
  description: 'Push each crate onto a goal.',
  pack: { title: 'Warehouse basics', position: 3, total: 4 },
} satisfies StoryPackPuzzle;

type HistorySource = { readonly definition: string; readonly state: string };

function startingHistory(source: HistorySource): string[] {
  const start = sokobanPuzzleContent.rules.initial(source.definition);
  return start.accepted && start.state !== source.state
    ? [start.state, source.state]
    : [source.state];
}

function restartState(definition: string): string {
  const initial = sokobanPuzzleContent.rules.initial(definition);
  if (!initial.accepted) throw new Error('Invalid restart');
  return initial.state;
}

function createHistoryStack(source: HistorySource) {
  const [history, setHistory] = createSignal(
    untrack(() => startingHistory(source))
  );
  const [cursor, setCursor] = createSignal(untrack(() => history().length - 1));
  return {
    state: () => history()[cursor()] ?? source.state,
    canUndo: () => cursor() > 0,
    canRedo: () => cursor() < history().length - 1,
    undo: () => setCursor((value) => value - 1),
    redo: () => setCursor((value) => value + 1),
    record: (next: string) => {
      setHistory((values) => [...values.slice(0, cursor() + 1), next]);
      setCursor((value) => value + 1);
    },
    restart: () => {
      setHistory([restartState(source.definition)]);
      setCursor(0);
    },
  };
}

type HistoryStack = ReturnType<typeof createHistoryStack>;

function HistoryControls(props: {
  readonly definition: string;
  readonly disabled: boolean;
  readonly stack: HistoryStack;
}): JSX.Element {
  return (
    <StoryControls
      disabled={props.disabled}
      readable={
        sokobanPuzzleContent.rules.validateDefinition(props.definition).valid
      }
      canUndo={props.stack.canUndo()}
      canRedo={props.stack.canRedo()}
      onUndo={props.stack.undo}
      onRedo={props.stack.redo}
      onRestart={props.stack.restart}
    />
  );
}

function HistoryWayOn(props: {
  readonly opened: string;
  readonly nextTitle: string | undefined;
  readonly complete: boolean;
  readonly onOpen: (destination: string) => void;
}): JSX.Element {
  return (
    <StoryWayOn
      opened={props.opened}
      nextTitle={props.nextTitle ?? 'Lift'}
      complete={props.complete}
      onOpen={props.onOpen}
    />
  );
}

function HistoryPlayer(props: {
  readonly definition: string;
  readonly disabled: boolean;
  readonly opened: string;
  readonly stack: HistoryStack;
  readonly onAction: (action: string) => void;
  readonly onOpenLibrary: () => void;
}): JSX.Element {
  return (
    <>
      <VisuallyHidden testId="story-way-on-opened">
        {props.opened}
      </VisuallyHidden>
      <SokobanPlayerView
        onReturnToLibrary={props.onOpenLibrary}
        context={{ kind: 'pack', shellOffersWayOn: true }}
        definition={props.definition}
        state={props.stack.state()}
        disabled={props.disabled}
        onAction={props.onAction}
      />
    </>
  );
}

type HistoryProps = {
  definition: string;
  state: string;
  disabled: boolean;
  onAction: (action: string) => void;
  onOpenLibrary: () => void;
  puzzle?: StoryPackPuzzle;
  nextTitle?: string;
};

function createHistoryRun(props: HistoryProps) {
  const rules = sokobanPuzzleContent.rules;
  const stack = createHistoryStack(props);
  const complete = createMemo(() =>
    rules.complete(props.definition, stack.state())
  );
  const [completionSaved, setCompletionSaved] = createSignal(
    untrack(() => complete())
  );
  const [opened, setOpened] = createSignal('');
  const open = (destination: string) => {
    setOpened(destination);
    props.onOpenLibrary();
  };
  const onAction = (action: string) => {
    const next = rules.apply(props.definition, stack.state(), action);
    if (!next.accepted) throw new Error('Player sent a refused move');
    props.onAction(action);
    if (rules.complete(props.definition, next.state)) setCompletionSaved(true);
    stack.record(next.state);
  };
  return { stack, complete, completionSaved, opened, open, onAction };
}

function figures(definition: string, state: string) {
  const values = sokobanPuzzleContent.statistics?.(definition, state) ?? {};
  return Object.entries(sokobanPuzzleFrame.stats).map(([key, label]) => ({
    key,
    label: label(),
    value: String(values[key] ?? 0),
  }));
}

export function SokobanHistory(props: HistoryProps) {
  const run = createHistoryRun(props);
  return (
    <StoryPackAttempt
      puzzle={props.puzzle ?? TWO_CRATES_PUZZLE}
      complete={run.complete()}
      solvedBefore={run.completionSaved()}
      figures={figures(props.definition, run.stack.state())}
      wayOn={
        <HistoryWayOn
          opened={run.opened()}
          nextTitle={props.nextTitle}
          complete={run.complete()}
          onOpen={run.open}
        />
      }
      disabled={props.disabled}
      player={
        <HistoryPlayer
          definition={props.definition}
          disabled={props.disabled}
          opened={run.opened()}
          stack={run.stack}
          onAction={run.onAction}
          onOpenLibrary={props.onOpenLibrary}
        />
      }
      controls={
        <HistoryControls
          definition={props.definition}
          disabled={props.disabled}
          stack={run.stack}
        />
      }
      replay={
        <Button
          title="Play again"
          icon={RotateCcwIcon}
          intent="neutral"
          variant="outline"
          size="md"
          keyHint="R"
          shortcuts={STORY_RESTART_SHORTCUTS}
          onClick={run.stack.restart}
        />
      }
    />
  );
}
