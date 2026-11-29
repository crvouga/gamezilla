import { ContentExperience } from '@libs/game-puzzle-client-ts/content-experience';
import type { ContentSection } from '@libs/game-puzzle-client-ts/content-places';
import type {
  PuzzleContentClient,
  PuzzleEditorProps,
  PuzzlePlayerProps,
} from '@libs/game-puzzle-client-ts/puzzle-content-client';
import {
  SpacesNavProvider,
  useSpacesNavBack,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { PuzzleContent } from '@pkgs/turn-game-shared-ts/puzzle-content';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import type { JSX } from '@solidjs/web';
import { createSignal, For, Show } from 'solid-js';
import { examplePuzzleContent } from './example-app-rules';

function CountingEditor(props: PuzzleEditorProps): JSX.Element {
  return (
    <TextInput
      label="Target"
      value={props.definition.slice(7)}
      maxlength={1}
      disabled={props.disabled}
      onChangeText={(value) => props.onChange(`target:${value}`)}
    />
  );
}

function CountingPlayer(props: PuzzlePlayerProps): JSX.Element {
  const canStep = (action: string): boolean =>
    examplePuzzleContent.rules.apply(props.definition, props.state, action)
      .accepted;
  return (
    <StackVertical gap="md">
      <P role="status">{props.state}</P>
      <Button
        title="Take one step"
        disabled={props.disabled || !canStep('step1')}
        onClick={() => props.onAction('step1')}
        dataSet={{ testid: 'counting-step-one' }}
      />
      <Button
        title="Take two steps"
        disabled={props.disabled || !canStep('step2')}
        onClick={() => props.onAction('step2')}
        dataSet={{ testid: 'counting-step-two' }}
      />
    </StackVertical>
  );
}

export const countingContentClient: PuzzleContentClient = {
  Player: CountingPlayer,
  frame: { stats: { remaining: () => 'Steps left' }, turnStatus: () => null },
  authoring: { initialDefinition: () => 'target:', Editor: CountingEditor },
};

/** The host's Back, as a space's bar draws it for whichever screen registered one. */
function ExampleBack(): JSX.Element {
  const back = useSpacesNavBack();
  return (
    <Button
      title="Back"
      intent="neutral"
      variant="ghost"
      onClick={() => back()?.()}
      dataSet={{ testid: Handles.navBack }}
    />
  );
}

/** The game's puzzle choices, each a screen of its own, as its menu offers them. */
const SECTIONS: readonly {
  section: ContentSection;
  screen: string;
  title: string;
}[] = [
  { section: 'play', screen: 'puzzle-library', title: 'Play puzzles' },
  { section: 'build', screen: 'puzzle-build', title: 'Build puzzles' },
  { section: 'history', screen: 'puzzle-history', title: 'History and stats' },
];

/** The game's choices: one button per puzzle section, by the app's handles. */
function ExampleChoices(props: {
  onChoose: (section: ContentSection) => void;
}): JSX.Element {
  return (
    <StackVertical gap="sm" dataSet={{ testid: Handles.gameChoices }}>
      <For each={SECTIONS}>
        {(entry) => (
          <Button
            title={entry.title}
            onClick={() => props.onChoose(entry.section)}
            dataSet={{ testid: Handles.gameChoice(entry.screen) }}
          />
        )}
      </For>
    </StackVertical>
  );
}

/**
 * The shared content experience of one harness game, as the app offers it:
 * the game's choices (play, build, history), each opening its own section,
 * whose Back from its list returns to the choices.
 */
export function ContentExampleClient(props: {
  gameId: string;
  title: string;
  content: PuzzleContent;
  client: PuzzleContentClient;
}): JSX.Element {
  const [section, setSection] = createSignal<ContentSection | null>(null);
  return (
    <SpacesNavProvider>
      <ExampleBack />
      <Show
        when={section()}
        keyed
        fallback={<ExampleChoices onChoose={setSection} />}
      >
        {(open) => (
          <ContentExperience
            gameId={props.gameId}
            title={props.title}
            content={props.content}
            client={props.client}
            section={open}
            onBack={() => setSection(null)}
          />
        )}
      </Show>
    </SpacesNavProvider>
  );
}
