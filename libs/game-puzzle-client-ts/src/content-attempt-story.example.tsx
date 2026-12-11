import type { ContentAttemptPlace } from '@libs/puzzle-draft-client-ts/content-places';
import type { PuzzleContentFrame } from '@libs/puzzle-draft-client-ts/puzzle-content-client';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  ArrowRightIcon,
  LayoutGridIcon,
  RedoIcon,
  RotateCcwIcon,
  UndoIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createSignal, Show, untrack } from 'solid-js';
import { fn } from 'storybook/test';
import {
  type AttemptFigure,
  type ContentAttemptPack,
  PuzzlePackStageScreenView,
  type PuzzlePackStageScreenViewProps,
} from './puzzle-pack-stage-screen-view';

export const ATTEMPT_STORY_ARGS = {
  status: 'ready',
  place: { screen: 'attempt' },
  onOpen: fn(),
  attempt: {
    id: 'a77e0000-0000-4000-8000-000000000001',
    sourceId: '7c1e0a00-0000-4000-8000-000000000001',
    packRevisionId: null,
    title: 'Count to seven',
    difficulty: 'Easy',
    description: 'Reach seven exactly, one or two steps at a time.',
  },
  playtest: false,
  saving: false,
  changeError: null,
  complete: false,
  rulesChanged: false,
  unopenable: false,
  onRetryChange: fn(),
  onReturnToLibrary: fn(),
} satisfies PuzzlePackStageScreenViewProps;

export const ATTEMPT_STORY_PARAMETERS = {
  appRouter: true,
  controls: {
    exclude: [
      'denial',
      'place',
      'attempt',
      'player',
      'controls',
      'wayOn',
      'keptPositions',
      'confirms',
    ],
  },
} as const;

export type StoryPackPuzzle = {
  readonly title: string;
  readonly difficulty: string;
  readonly description: string;
  readonly pack: ContentAttemptPack | null;
};

export function StoryPackActions(props: {
  readonly next?: { title: string; open: () => void } | undefined;
  readonly onOverview?: (() => void) | undefined;
  readonly overview?: string | undefined;
}): JSX.Element {
  return (
    <>
      <Show when={props.next}>
        {(next) => (
          <Button
            title={`Next puzzle: ${next().title}`}
            icon={ArrowRightIcon}
            size="md"
            fullWidth
            onClick={next().open}
            dataSet={{ testid: 'content-next-puzzle' }}
          />
        )}
      </Show>
      <Button
        title={props.overview ?? 'Pack overview'}
        icon={LayoutGridIcon}
        intent="neutral"
        variant="outline"
        size="md"
        fullWidth
        onClick={props.onOverview}
      />
    </>
  );
}

function StoryPackAttemptControls(props: {
  readonly disabled: boolean;
  readonly played: boolean;
}): JSX.Element {
  return (
    <StackHorizontal gap="sm" wrap shrink>
      <Button
        title="Undo"
        icon={UndoIcon}
        intent="neutral"
        variant="outline"
        size="sm"
        disabled={props.disabled || !props.played}
      />
      <Button
        title="Redo"
        icon={RedoIcon}
        intent="neutral"
        variant="outline"
        size="sm"
        disabled
      />
      <Button
        title="Restart"
        icon={RotateCcwIcon}
        intent="neutral"
        variant="outline"
        size="sm"
        disabled={props.disabled}
      />
    </StackHorizontal>
  );
}

function storyAttempt(puzzle: StoryPackPuzzle) {
  return {
    id: 'a77e0000-0000-4000-8000-0000000000b1',
    sourceId: '7c1e0a00-0000-4000-8000-0000000000b1',
    packRevisionId:
      puzzle.pack === null ? null : '7c1e0a00-0000-4000-8000-0000000000b2',
    title: puzzle.title,
    difficulty: puzzle.difficulty,
    description: puzzle.description,
  };
}

export function StoryPackAttempt(props: {
  readonly puzzle: StoryPackPuzzle;
  readonly complete?: boolean | undefined;
  readonly saving?: boolean | undefined;
  readonly next?: { title: string; open: () => void } | undefined;
  readonly disabled?: boolean | undefined;
  readonly played?: boolean | undefined;
  readonly player: JSX.Element;
  readonly support?: JSX.Element;
  readonly controls?: JSX.Element;
  readonly replay?: JSX.Element;
  readonly wayOn?: JSX.Element;
  readonly figures?: readonly AttemptFigure[] | undefined;
  readonly figuresPlacement?: PuzzleContentFrame['figuresPlacement'];
  readonly solvedBefore?: boolean | undefined;
  readonly place?: ContentAttemptPlace['screen'] | undefined;
}): JSX.Element {
  const [place, setPlace] = createSignal<ContentAttemptPlace>({
    screen: untrack(() => props.place) ?? 'attempt',
  });
  return (
    <>
      <PuzzlePackStageScreenView
        status="ready"
        place={place()}
        onOpen={setPlace}
        figures={props.figures}
        figuresPlacement={props.figuresPlacement}
        attempt={storyAttempt(props.puzzle)}
        pack={props.puzzle.pack}
        playtest={false}
        saving={props.saving === true}
        changeError={null}
        complete={props.complete === true}
        solvedBefore={props.solvedBefore}
        rulesChanged={false}
        unopenable={false}
        player={props.player}
        support={props.support}
        replay={props.replay}
        wayOn={
          props.wayOn ?? (
            <StoryPackActions next={props.complete ? props.next : undefined} />
          )
        }
        controls={
          props.controls ?? (
            <StoryPackAttemptControls
              disabled={props.disabled === true}
              played={props.played !== false}
            />
          )
        }
        onRetryChange={fn()}
        onReturnToLibrary={fn()}
      />
    </>
  );
}
