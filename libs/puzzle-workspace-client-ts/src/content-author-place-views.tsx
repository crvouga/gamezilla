import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { ContentAuthorScreenViewProps } from './content-author-screen-view';
import { ContentDraftMetadata } from './content-draft-metadata';

type View = ContentAuthorScreenViewProps;

function DoneButton(props: { view: View }): JSX.Element {
  const { t } = useLingui();
  return (
    <Button
      title={t`Done`}
      intent="neutral"
      variant="outline"
      size="lg"
      fullWidth
      onClick={() => props.view.onOpen({ screen: 'board' })}
      dataSet={{ testid: 'content-step-done' }}
    />
  );
}

/**
 * `details`: the draft's title, description and difficulty. Every change
 * is saved as it is typed (the shell's save line says so); Done returns to
 * the board.
 */
export function ContentAuthorDetailsView(props: { view: View }): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical width="full" maxWidth="prose" gap="md">
      <Card dataSet={{ testid: 'content-author-details' }}>
        <ContentDraftMetadata
          body={props.view.body}
          disabled={props.view.metadataDisabled}
          onChange={props.view.onChangeBody}
        />
      </Card>
      <Button
        title={t`Done`}
        intent="neutral"
        variant="outline"
        size="lg"
        fullWidth
        onClick={() => props.view.onOpen({ screen: 'board' })}
        dataSet={{ testid: 'content-details-done' }}
      />
    </StackVertical>
  );
}

/**
 * `board`: the game's own editor (a pack: its puzzles), the stage itself.
 * The shell heads it with the way back and the details, says where the
 * draft stands right above it, and keeps undo and redo in the bar under it.
 */
export function ContentAuthorBoardView(props: { view: View }): JSX.Element {
  return (
    <StackVertical gap="md" dataSet={{ testid: 'content-author-stage' }}>
      {props.view.stage}
      <Show
        when={props.view.kind === 'puzzle' && props.view.playable === false}
      >
        <Text
          variant="caption"
          tone="warning"
          testId="content-author-board-unplayable"
        >
          <Trans>Cannot be played yet. Fix the board.</Trans>
        </Text>
      </Show>
    </StackVertical>
  );
}

/** `preview`: the draft as a solver sees it; nothing here changes it. */
export function ContentAuthorPreviewView(props: { view: View }): JSX.Element {
  return (
    <StackVertical
      width="full"
      maxWidth="prose"
      gap="lg"
      dataSet={{ testid: 'content-author-preview' }}
    >
      {props.view.preview}
      <Show
        when={
          !(
            props.view.place.screen === 'preview' &&
            props.view.place.puzzleId !== null
          )
        }
      >
        <DoneButton view={props.view} />
      </Show>
    </StackVertical>
  );
}

/**
 * `publish`: the one next action over the steps to publish (a puzzle's
 * playtest first among them), what the last check found, and viewing or
 * withdrawing what is published.
 */
export function ContentAuthorPublishView(props: { view: View }): JSX.Element {
  return (
    <StackVertical
      width="full"
      maxWidth="prose"
      gap="md"
      dataSet={{ testid: 'content-author-publish' }}
    >
      {props.view.publication}
    </StackVertical>
  );
}

/** `copies`: the draft's kept copies; choosing one continues from it. */
export function ContentAuthorCopiesView(props: { view: View }): JSX.Element {
  return (
    <StackVertical
      width="full"
      maxWidth="prose"
      gap="lg"
      dataSet={{ testid: 'content-author-copies' }}
    >
      {props.view.keptCopies}
      <DoneButton view={props.view} />
    </StackVertical>
  );
}
