import {
  StoryPackActions,
  StoryPackAttempt,
  type StoryPackPuzzle,
} from '@libs/game-puzzle-client-ts/content-attempt-story.example';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Show, untrack } from 'solid-js';
import { SokobanPlayerView } from './sokoban-player';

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
          intent="neutral"
          variant="outline"
          size="sm"
          disabled={props.disabled || !props.canUndo}
          onClick={props.onUndo}
        />
        <Button
          title="Redo"
          intent="neutral"
          variant="outline"
          size="sm"
          disabled={props.disabled || !props.canRedo}
          onClick={props.onRedo}
        />
        <Button
          title="Restart"
          intent="neutral"
          variant="outline"
          size="sm"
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

export function SokobanHistory(props: {
  definition: string;
  state: string;
  disabled: boolean;
  onAction: (action: string) => void;
  onOpenLibrary: () => void;
  puzzle?: StoryPackPuzzle;
  nextTitle?: string;
}) {
  const rules = sokobanPuzzleContent.rules;
  const [history, setHistory] = createSignal(
    untrack(() => {
      const start = rules.initial(props.definition);
      return start.accepted && start.state !== props.state
        ? [start.state, props.state]
        : [props.state];
    })
  );
  const [cursor, setCursor] = createSignal(untrack(() => history().length - 1));
  const state = () => history()[cursor()] ?? props.state;
  const complete = createMemo(() => rules.complete(props.definition, state()));
  const [completionSaved, setCompletionSaved] = createSignal(
    untrack(() => complete())
  );
  const [opened, setOpened] = createSignal('');
  const open = (destination: string) => {
    setOpened(destination);
    props.onOpenLibrary();
  };
  return (
    <StoryPackAttempt
      puzzle={props.puzzle ?? TWO_CRATES_PUZZLE}
      complete={complete()}
      solvedBefore={completionSaved()}
      wayOn={
        <StoryWayOn
          opened={opened()}
          nextTitle={props.nextTitle ?? 'Lift'}
          complete={complete()}
          onOpen={open}
        />
      }
      disabled={props.disabled}
      player={
        <>
          <VisuallyHidden testId="story-way-on-opened">
            {opened()}
          </VisuallyHidden>
          <SokobanPlayerView
            onReturnToLibrary={props.onOpenLibrary}
            context={{ kind: 'pack', shellOffersWayOn: true }}
            definition={props.definition}
            state={state()}
            disabled={props.disabled}
            onAction={(action) => {
              const next = rules.apply(props.definition, state(), action);
              if (!next.accepted) throw new Error('Player sent a refused move');
              props.onAction(action);
              if (rules.complete(props.definition, next.state))
                setCompletionSaved(true);
              setHistory((values) => [
                ...values.slice(0, cursor() + 1),
                next.state,
              ]);
              setCursor((value) => value + 1);
            }}
          />
        </>
      }
      controls={
        <StoryControls
          disabled={props.disabled}
          readable={rules.validateDefinition(props.definition).valid}
          canUndo={cursor() > 0}
          canRedo={cursor() < history().length - 1}
          onUndo={() => setCursor((value) => value - 1)}
          onRedo={() => setCursor((value) => value + 1)}
          onRestart={() => {
            const initial = rules.initial(props.definition);
            if (!initial.accepted) throw new Error('Invalid restart');
            setHistory([initial.state]);
            setCursor(0);
          }}
        />
      }
    />
  );
}
