import { ContentAuthorScreenView } from '@libs/puzzle-workspace-client-ts/content-author-screen-view';
import { StoryDraftHistory } from '@libs/puzzle-workspace-client-ts/content-story.example';
import type { JSX } from '@solidjs/web';
import { fn } from 'storybook/test';

export function StoryPuzzleBuilder(props: {
  readonly title: string;
  readonly description: string;
  readonly difficulty: string;
  readonly definition: string;
  readonly disabled: boolean;
  readonly undoable?: boolean | undefined;
  readonly stage: JSX.Element;
}): JSX.Element {
  return (
    <ContentAuthorScreenView
      status="ready"
      documentId="5d0c1a00-0000-4000-8000-0000000000b1"
      draftId="5d0c1a00-0000-4000-8000-0000000000b2"
      kind="puzzle"
      body={{
        title: props.title,
        description: props.description,
        difficulty: props.difficulty,
        definition: props.definition,
      }}
      save={{ saving: props.disabled, dirty: props.disabled, error: null }}
      conflicted={false}
      metadataDisabled={props.disabled}
      disabled={props.disabled}
      place={{ screen: 'board' }}
      onOpen={fn()}
      standing={{ kind: 'playtest' }}
      history={
        <StoryDraftHistory
          disabled={props.disabled || props.undoable === false}
        />
      }
      stage={props.stage}
      onChangeBody={fn()}
      onSaveAgain={fn()}
      onReturnToLibrary={fn()}
      onLeave={fn()}
    />
  );
}
