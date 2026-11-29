import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';
import type { ContentAuthorScreenViewProps } from './content-author-screen-view';
import type { ContentBuilderStanding } from './content-builder-standing';
import { publicationCopyLabel } from './content-publication-copy-view';

type View = ContentAuthorScreenViewProps;

/** Where checking and publishing stands, as its row's caption. */
function useStandingValue(): (standing: ContentBuilderStanding) => string {
  const { t } = useLingui();
  return (standing) => {
    if (standing.kind === 'puzzles')
      return standing.waiting.length === 1
        ? t`1 puzzle in the pack is still a draft`
        : t`${standing.waiting.length} puzzles in the pack are still drafts`;
    if (standing.kind === 'fix') return t`Fix the board, then playtest`;
    if (standing.kind === 'playtest') return t`Playtest next, then validate`;
    if (standing.kind === 'validate')
      return standing.invalid
        ? t`Validation found something to fix`
        : t`Validate next, then publish`;
    if (standing.kind === 'publish') return t`Ready to publish`;
    if (standing.kind === 'reading')
      return publicationCopyLabel({ kind: 'reading' });
    return standing.kind === 'pending'
      ? publicationCopyLabel(standing)
      : publicationCopyLabel({ kind: 'edition', current: standing.current });
  };
}

/** The next step's command: filled, and it leads to where the step is taken. */
function NextButton(props: {
  title: string;
  testid: string;
  onPress: () => void;
}): JSX.Element {
  return (
    <Button
      title={props.title}
      intent="primary"
      variant="solid"
      size="sm"
      onClick={() => props.onPress()}
      dataSet={{ testid: props.testid }}
    />
  );
}

/**
 * A next step taken on the publish screen: its name, then that screen.
 * Quiet when nothing is ready to take there yet.
 */
function PublishNext(props: {
  view: View;
  title: string;
  quiet?: boolean;
}): JSX.Element {
  return (
    <Show
      when={props.quiet !== true}
      fallback={
        <Button
          title={props.title}
          intent="neutral"
          variant="outline"
          size="sm"
          onClick={() => props.view.onOpen({ screen: 'publish' })}
          dataSet={{ testid: 'content-open-publish' }}
        />
      }
    >
      <NextButton
        title={props.title}
        testid="content-open-publish"
        onPress={() => props.view.onOpen({ screen: 'publish' })}
      />
    </Show>
  );
}

/**
 * The one next step, the bar's only filled command: finish a pack's draft
 * puzzle, choose a draft copy, playtest, validate, publish, or view what is
 * published. A board to fix and a copy on its way lead to the publish
 * screen, where they are said.
 */
function NextStep(props: { view: View }): JSX.Element {
  const { t } = useLingui();
  const standing = () => props.view.standing;
  const waiting = () => {
    const current = standing();
    return current.kind === 'puzzles' ? (current.waiting[0] ?? '') : '';
  };
  const invalid = () => {
    const current = standing();
    return current.kind === 'validate' && current.invalid;
  };
  const published = () => {
    const current = standing();
    return current.kind === 'published' && current.current;
  };
  return (
    <Switch
      fallback={<PublishNext view={props.view} title={t`Publish`} quiet />}
    >
      {/* A failed save leads with its own retry, in the notice above. */}
      <Match when={props.view.save.error !== null}>
        <PublishNext view={props.view} title={t`Publish`} quiet />
      </Match>
      <Match when={props.view.conflicted}>
        <NextButton
          title={t`Choose a copy`}
          testid="content-author-next"
          onPress={() => props.view.onOpen({ screen: 'copies' })}
        />
      </Match>
      <Match when={standing().kind === 'puzzles'}>
        <NextButton
          title={t`Finish ${waiting()}`}
          testid="content-open-waiting"
          onPress={() => props.view.onOpenWaiting?.()}
        />
      </Match>
      <Match when={standing().kind === 'playtest'}>
        <PublishNext view={props.view} title={t`Playtest`} />
      </Match>
      <Match when={invalid()}>
        <PublishNext view={props.view} title={t`Correct the draft`} />
      </Match>
      <Match when={standing().kind === 'validate'}>
        <PublishNext view={props.view} title={t`Validate`} />
      </Match>
      <Match when={standing().kind === 'publish' && props.view.refused}>
        <PublishNext view={props.view} title={t`Correct the draft`} />
      </Match>
      <Match when={standing().kind === 'publish'}>
        <PublishNext view={props.view} title={t`Publish`} />
      </Match>
      <Match when={published()}>
        <NextButton
          title={t`View published`}
          testid="content-view-publication"
          onPress={() => props.view.onViewPublication?.()}
        />
      </Match>
    </Switch>
  );
}

/**
 * The next step is taken somewhere other than the publish screen: a pack's
 * draft puzzle, a draft copy to choose, or the published edition.
 */
function leadsElsewhere(view: View): boolean {
  if (view.save.error !== null) return false;
  const standing = view.standing;
  return (
    view.conflicted ||
    standing.kind === 'puzzles' ||
    (standing.kind === 'published' && standing.current)
  );
}

/**
 * The builder's own commands, in the bar under the board beside undo and
 * redo: a look at the draft as a solver sees it, its kept copies, and the
 * one next step toward publishing as the bar's only filled command.
 */
export function ContentAuthorActions(props: { view: View }): JSX.Element {
  const { t } = useLingui();
  const standing = useStandingValue();
  return (
    <StackVertical gap="sm">
      <StackHorizontal gap="sm" wrap>
        <Button
          title={t`Preview`}
          intent="neutral"
          variant="outline"
          size="sm"
          // A change still being kept would preview the copy before it.
          disabled={props.view.disabled || props.view.previewable === false}
          onClick={() =>
            props.view.onOpen({ screen: 'preview', puzzleId: null })
          }
          dataSet={{ testid: 'content-preview' }}
        />
        <Button
          title={t`Copies (${props.view.copies ?? 0})`}
          intent="neutral"
          variant="outline"
          size="sm"
          onClick={() => props.view.onOpen({ screen: 'copies' })}
          dataSet={{ testid: 'content-open-copies' }}
        />
        {/* A next step taken elsewhere keeps publishing a quiet press away. */}
        <Show when={leadsElsewhere(props.view)}>
          <PublishNext view={props.view} title={t`Publish`} quiet />
        </Show>
        <NextStep view={props.view} />
      </StackHorizontal>
      <Text variant="caption" tone="secondary" testId="content-author-standing">
        {props.view.refused === true
          ? t`Did not go ahead. Correct the draft, then publish again.`
          : standing(props.view.standing)}
      </Text>
    </StackVertical>
  );
}
