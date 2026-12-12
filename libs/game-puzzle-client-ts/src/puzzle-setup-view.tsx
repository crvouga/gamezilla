import type { PuzzleFeedConfig } from '@libs/game-puzzle-shared-ts/feed-config';
import { puzzleFeedHasNarrowingFilters } from '@libs/game-puzzle-shared-ts/feed-config';
import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { EmbeddedScreen } from '@pkgs/ui-root-client-ts/embedded-screen';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { PlayIcon, WifiOffIcon } from '@pkgs/ui-root-client-ts/icons';
import {
  SearchArt,
  TimeControlArt,
} from '@pkgs/ui-root-client-ts/illustration';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';
import { PuzzleFeedSettingsView } from './puzzle-feed-settings-view';
import type { PuzzleSetupViewProps } from './puzzle-play-screen-model';

function isEmptyForNoFailedAttempts(config: PuzzleFeedConfig): boolean {
  return config.historyFilter === 'failed' && config.themes.length === 0;
}

function ExhaustedBody(props: { config: PuzzleFeedConfig }): JSX.Element {
  return (
    <Switch
      fallback={
        <Trans>
          Nothing synced near this rating yet. Change the target rating to keep
          playing.
        </Trans>
      }
    >
      <Match when={isEmptyForNoFailedAttempts(props.config)}>
        <Text variant="inherit" testId="chess-puzzle-empty-pool-no-failed">
          <Trans>
            You have no failed puzzles yet. Puzzles you fail show here to try
            again.
          </Trans>
        </Text>
      </Match>
      <Match when={puzzleFeedHasNarrowingFilters(props.config)}>
        <Trans>
          You have played every puzzle that matches your history and theme
          filters. Include played puzzles or change the puzzle settings.
        </Trans>
      </Match>
    </Switch>
  );
}

function ExhaustedState(props: PuzzleSetupViewProps): JSX.Element {
  return (
    <EmptyState
      icon={SearchArt}
      title={<Trans>No puzzles match your feed</Trans>}
      body={<ExhaustedBody config={props.feed.config} />}
      action={
        puzzleFeedHasNarrowingFilters(props.feed.config)
          ? {
              label: <Trans>Include played puzzles</Trans>,
              onClick: props.onIncludeAllPuzzles,
            }
          : undefined
      }
      dataSet={{ testid: 'chess-puzzle-empty-pool' }}
    />
  );
}

function StatusState(props: PuzzleSetupViewProps): JSX.Element {
  return (
    <Switch>
      <Match when={props.stage === 'offline'}>
        <EmptyState
          icon={WifiOffIcon}
          title={<Trans>You're offline</Trans>}
          body={
            <Trans>
              Puzzles download the first time you open the feed. Reconnect and
              they will appear here.
            </Trans>
          }
          dataSet={{ testid: 'chess-puzzle-offline' }}
        />
      </Match>
      <Match when={props.stage === 'limited' && props.denial} keyed>
        {(denial) => <DenialSurfaceView denial={denial} />}
      </Match>
      <Match when={props.stage === 'empty'}>
        <ExhaustedState {...props} />
      </Match>
    </Switch>
  );
}

function StartButton(props: PuzzleSetupViewProps): JSX.Element {
  return (
    <StackVertical gap="sm">
      <Button
        title={<Trans>Solve puzzles</Trans>}
        icon={PlayIcon}
        fullWidth
        loading={props.stage === 'loading'}
        disabled={props.stage !== 'ready'}
        onClick={() => props.onStart()}
        dataSet={{ testid: Handles.chessPuzzleStart }}
      />
      <Show when={props.allowanceLabel.length > 0}>
        <P
          variant="caption"
          tone="secondary"
          align="center"
          testId="chess-puzzle-remaining-today"
        >
          {props.allowanceLabel}
        </P>
      </Show>
    </StackVertical>
  );
}

/**
 * The puzzle feed's Setup screen: what the feed serves, why there may be
 * no puzzle to start (offline, the rated limit, an exhausted feed), and
 * the one button that starts solving. A watcher waits for the host.
 */
export function PuzzleSetupView(props: PuzzleSetupViewProps): JSX.Element {
  return (
    <StackVertical
      grow
      self="stretch"
      testId={Handles.chessPuzzleSetup}
      dataSet={{ stage: props.stage }}
    >
      {props.probe}
      {props.notices}
      <EmbeddedScreen screenId="puzzle-setup" title={<Trans>Puzzles</Trans>}>
        <Show
          when={props.stage !== 'waiting'}
          fallback={
            <EmptyState
              icon={TimeControlArt}
              title={<Trans>Waiting for the host</Trans>}
              body={<Trans>The host hasn't started a puzzle yet.</Trans>}
              dataSet={{ testid: 'chess-puzzle-waiting-for-host' }}
            />
          }
        >
          <StackVertical gap="xl">
            <StatusState {...props} />
            <StartButton {...props} />
            <PuzzleFeedSettingsView feed={props.feed} />
          </StackVertical>
        </Show>
      </EmbeddedScreen>
    </StackVertical>
  );
}
