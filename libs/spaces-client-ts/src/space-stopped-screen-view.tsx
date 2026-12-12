import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { SpaceShell } from '@pkgs/space-ui-client-ts/space-shell';
import { useSetAppFrameHeader } from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { GamesArt } from '@pkgs/ui-root-client-ts/illustration';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';

import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import {
  type SpaceActivityDay,
  SpaceActivityTimeline,
} from './space-activity-sheet-view';
import { SpaceRecoveryState } from './space-recovery-state';

export type SpaceStoppedScreenViewProps = {
  readonly title: string;
  readonly hostName: string;
  /** The game the space was on when it stopped, when one was chosen. */
  readonly lastGame?: string | null | undefined;
  /** What happened in the space up to the stop, newest day first. */
  readonly days?: readonly SpaceActivityDay[] | undefined;
  readonly earlier?: number | undefined;
  readonly onShowEarlier?: (() => void) | undefined;
  readonly onBackToSpaces: () => void;
};

function StoppedNotice(props: {
  readonly body: string;
  readonly onBackToSpaces: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <SpaceRecoveryState
      icon={GamesArt}
      title={t`This space has stopped`}
      body={props.body}
    >
      <Button
        title={<Trans>Back to Spaces</Trans>}
        flex={1}
        onClick={() => props.onBackToSpaces()}
        dataSet={{ testid: Handles.spaceStoppedBack }}
      />
    </SpaceRecoveryState>
  );
}

function StoppedHistory(props: {
  readonly lastGame: string | null;
  readonly days: readonly SpaceActivityDay[];
  readonly earlier: number;
  readonly onShowEarlier: () => void;
}): JSX.Element {
  return (
    <>
      <Show when={props.lastGame}>
        {(game) => (
          <P
            tone="secondary"
            align="center"
            testId={Handles.spaceStoppedLastGame}
          >
            <Trans>It stopped while on {game()}</Trans>
          </P>
        )}
      </Show>
      <Show when={props.days.length > 0}>
        <StackVertical gap="sm">
          <H2 size="subtitle">
            <Trans>Activity</Trans>
          </H2>
          <SpaceActivityTimeline
            days={props.days}
            earlier={props.earlier}
            onShowEarlier={props.onShowEarlier}
          />
        </StackVertical>
      </Show>
    </>
  );
}

/**
 * Presentational screen shown when a visited space has stopped: the space's
 * own top bar (back and the space's name) over a body that says it stopped,
 * what it was on when it stopped and everything that happened in it, and
 * offers the way back to Spaces. A stopped space is never deleted; it stays
 * listed for its host under "Stopped spaces".
 */
export function SpaceStoppedScreenView(
  props: SpaceStoppedScreenViewProps
): JSX.Element {
  const { t } = useLingui();
  useSetAppFrameHeader(false);
  const body = (): string => {
    const label = props.title;
    const username = props.hostName;
    return username.length > 0 ? t`${label}, hosted by ${username}` : label;
  };
  const days = (): readonly SpaceActivityDay[] => props.days ?? [];
  const lastGame = (): string | null => props.lastGame ?? null;
  const hasHistory = (): boolean => days().length > 0 || lastGame() !== null;
  return (
    <SpaceShell
      spaceName={props.title}
      role="guest"
      onBack={() => props.onBackToSpaces()}
      backLabel={t`Back to Spaces`}
      nameAs="context"
      testIds={{ back: Handles.spaceBackToSpaces, name: Handles.spaceName }}
      dataSet={{ testid: Handles.spaceStopped, screen: 'space-stopped' }}
    >
      <Show
        when={hasHistory()}
        fallback={
          <StoppedNotice
            body={body()}
            onBackToSpaces={() => props.onBackToSpaces()}
          />
        }
      >
        <StackVertical gap="lg" paddingX="lg" paddingY="lg">
          <StoppedNotice
            body={body()}
            onBackToSpaces={() => props.onBackToSpaces()}
          />
          <StoppedHistory
            lastGame={lastGame()}
            days={days()}
            earlier={props.earlier ?? 0}
            onShowEarlier={() => props.onShowEarlier?.()}
          />
        </StackVertical>
      </Show>
    </SpaceShell>
  );
}
