import {
  ContentChips,
  ContentDifficultyChip,
} from '@libs/puzzle-publication-client-ts/content-chips';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { PreviewCardGrid } from '@pkgs/ui-root-client-ts/preview-card-grid';
import type { JSX } from '@solidjs/web';
import { For, Match, Show, Switch } from 'solid-js';
import {
  ContentLibraryCard,
  type ContentLibraryProgress,
  ContentProgressLine,
} from './content-library-card';

type ListedAttempt = {
  readonly id: string;
  readonly title: string;
  readonly preview?: string | undefined;
  readonly difficulty?: string | undefined;
  readonly pack?:
    | (ContentLibraryProgress & { readonly title: string })
    | undefined;
};

export type ContentAttemptList = 'unfinished' | 'finished' | 'playtest';

function ListTitle(props: { list: ContentAttemptList }): JSX.Element {
  return (
    <Switch>
      <Match when={props.list === 'unfinished'}>
        <Trans>Continue playing</Trans>
      </Match>
      <Match when={props.list === 'finished'}>
        <Trans>Solved</Trans>
      </Match>
      <Match when={props.list === 'playtest'}>
        <Trans>Playtests of your drafts</Trans>
      </Match>
    </Switch>
  );
}

function ListFooter(props: { list: ContentAttemptList }): JSX.Element {
  return (
    <Switch>
      <Match when={props.list === 'unfinished'}>
        <Trans>
          Each puzzle keeps your place, even if its author changes it later.
        </Trans>
      </Match>
      <Match when={props.list === 'playtest'}>
        <Trans>Practice runs don't count toward your progress.</Trans>
      </Match>
    </Switch>
  );
}

function difficultyOf(difficulty: string | undefined): JSX.Element | undefined {
  return difficulty ? (
    <ContentChips>
      <ContentDifficultyChip difficulty={difficulty} />
    </ContentChips>
  ) : undefined;
}

function packOf(
  pack: ListedAttempt['pack'],
  solved: boolean
): JSX.Element | undefined {
  return pack === undefined ? undefined : (
    <ContentProgressLine progress={pack} pack={pack.title} solved={solved} />
  );
}

/**
 * One list of the person's attempts, each row opening where they left it,
 * as compact rows at every width: what to continue, what is solved, or the
 * playtests of their drafts.
 */
export function ContentAttemptSection(props: {
  list: ContentAttemptList;
  attempts: readonly ListedAttempt[];
  renderPreview: ((definition: string) => JSX.Element) | undefined;
  onOpenAttempt: (attemptId: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={props.attempts.length > 0}>
      <PreviewCardGrid
        layout="rows"
        title={<ListTitle list={props.list} />}
        footer={
          props.list === 'finished' ? undefined : (
            <ListFooter list={props.list} />
          )
        }
      >
        <For each={props.attempts.map((attempt) => attempt.id)}>
          {(id) => {
            const attempt = () =>
              props.attempts.find((entry) => entry.id === id);
            return (
              <ContentLibraryCard
                kind="puzzle"
                title={(attempt()?.title ?? '') || t`Saved puzzle`}
                preview={attempt()?.preview}
                renderPreview={props.renderPreview}
                caption={difficultyOf(attempt()?.difficulty)}
                meta={packOf(attempt()?.pack, props.list === 'finished')}
                onOpen={() => props.onOpenAttempt(id)}
                testid={`content-attempt-${id}`}
              />
            );
          }}
        </For>
      </PreviewCardGrid>
    </Show>
  );
}
