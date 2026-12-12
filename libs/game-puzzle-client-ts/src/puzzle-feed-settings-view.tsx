import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';
import {
  PuzzleFeedAdvanceView,
  PuzzleFeedHistoryView,
} from './puzzle-feed-choice-views';
import { PuzzleFeedTargetView } from './puzzle-feed-target-view';
import { PuzzleFeedThemesView } from './puzzle-feed-themes-view';
import type { PuzzleFeedSettingsModel } from './puzzle-play-screen-model';

/**
 * What the feed serves, every setting inline and saved as it changes, and
 * how many puzzles fit. Customizing is for accounts; a guest is told how
 * to get one instead.
 */
export function PuzzleFeedSettingsView(props: {
  readonly feed: PuzzleFeedSettingsModel;
}): JSX.Element {
  return (
    <Switch>
      <Match when={props.feed.status === 'locked' && props.feed.denial} keyed>
        {(denial) => <DenialSurfaceView denial={denial} variant="compact" />}
      </Match>
      <Match when={props.feed.status === 'loading'}>
        <LoadingState variant="compact" />
      </Match>
      <Match when={props.feed.status === 'ready'}>
        <StackVertical gap="xl">
          <P
            variant="caption"
            tone="secondary"
            testId={Handles.chessPuzzleFeedPool}
          >
            <Trans>
              {props.feed.matched} matching · {props.feed.total} local puzzles
            </Trans>
          </P>
          <PuzzleFeedTargetView feed={props.feed} />
          <PuzzleFeedHistoryView feed={props.feed} />
          <Show when={props.feed.themes !== null}>
            <PuzzleFeedThemesView feed={props.feed} />
          </Show>
          <PuzzleFeedAdvanceView feed={props.feed} />
        </StackVertical>
      </Match>
    </Switch>
  );
}
