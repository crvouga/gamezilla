import { GameSetupMode } from '@libs/spaces-client-ts/game-setup-mode';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { GameActionButton } from '@pkgs/ui-root-client-ts/game-action-button';
import {
  GameLobbyDock,
  GameModeCard,
} from '@pkgs/ui-root-client-ts/game-lobby';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { createFrameChoices } from './game-frame-choice';
import { FrameLobbyPage } from './game-frame-shell';
import type { FrameInvitee } from './game-frame-view-types';
import type { FramePlaceProps } from './game-session-screen-view';
import { PlayFriendPersonRow } from './play-friend-person-row';

/** Opening the table, at the foot of the screen where its set-up keeps Start. */
function EntryDock(props: FramePlaceProps): JSX.Element {
  return (
    <GameLobbyDock
      status={
        <P variant="bodyBold" role="status" testId="play-friend-entry-line">
          <Show
            when={(props.opponents?.length ?? 0) > 0}
            fallback={
              <Trans>
                Open a table, then people in this space take its seats.
              </Trans>
            }
          >
            <Trans>Invite someone, or open a table anyone here can join.</Trans>
          </Show>
        </P>
      }
    >
      <GameActionButton
        variant="solid"
        size="lg"
        title={<Trans>Open table</Trans>}
        operation={() =>
          props.onChoose({ operation: 'create', mode: props.mode })
        }
        dataSet={{ testid: 'game-session-create' }}
      />
    </GameLobbyDock>
  );
}

/**
 * The other people in the space, each one press from a game with them: the
 * press opens a table and invites them to its open seat. The room answers
 * in the lobby it opens, so a refusal is said there, over the open seat.
 */
function Opponents(
  props: FramePlaceProps & { readonly listed: readonly FrameInvitee[] }
): JSX.Element {
  const choices = createFrameChoices(() => undefined);
  return (
    <MenuSection
      title={
        <Show
          when={props.listed.length > 0}
          fallback={<Trans>People in this space</Trans>}
        >
          <Trans>People in this space · {props.listed.length}</Trans>
        </Show>
      }
      dataSet={{ testid: 'play-friend-opponents' }}
    >
      <Show
        when={props.listed.length > 0}
        fallback={
          <MenuRow
            title={<Trans>Nobody else is in this space yet</Trans>}
            caption={<Trans>Open a table, then share the space.</Trans>}
            dataSet={{ testid: 'play-friend-nobody' }}
          />
        }
      >
        <For each={props.listed}>
          {(invitee) => (
            <PlayFriendPersonRow
              choices={choices}
              id="play-friend-challenge"
              invitee={invitee}
              people={props.people}
              caption={<Trans>Invite to play</Trans>}
              operation={() => props.onChallenge(invitee.person)}
            />
          )}
        </For>
      </Show>
    </MenuSection>
  );
}

/**
 * Play a Friend before any game: what the game is, then the people in the
 * space, each one press from a game with them, and Open table for a table
 * anyone here may sit at. Opening this screen creates nothing. Someone who
 * may not open a table is told the host does.
 */
export function PlaySetupEntry(props: FramePlaceProps): JSX.Element {
  return (
    <FrameLobbyPage
      {...props}
      screenId={props.mode}
      dock={
        <Show when={props.canCreate}>
          <EntryDock {...props} />
        </Show>
      }
    >
      <GameSetupMode />
      <GameModeCard
        eyebrow={
          <>
            <Trans>Play with friends</Trans>
            {'\u00a0· '}
            <Text variant="inherit" testId="play-friend-unrated">
              <Trans>Unrated</Trans>
            </Text>
          </>
        }
        title={props.title}
        summary={props.goal}
        dataSet={{ testid: 'play-friend-mode' }}
      />
      <Show when={props.canCreate ? props.opponents : null}>
        {(people) => <Opponents {...props} listed={people()} />}
      </Show>
      <Show when={!props.canCreate}>
        <Notice>
          <Trans>Waiting for the host to start a game.</Trans>
        </Notice>
      </Show>
    </FrameLobbyPage>
  );
}
