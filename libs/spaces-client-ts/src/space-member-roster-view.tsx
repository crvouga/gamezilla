import { Handles } from '@libs/test-ids-shared-ts/handles';
import { resolveParticipantColor } from '@pkgs/collab-root-shared-ts/participant-color';
import type { PresenceRosterRow } from '@pkgs/collab-ui-client-ts/presence-roster-list';
import { PresenceRosterList } from '@pkgs/collab-ui-client-ts/presence-roster-list';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { RoomActor } from '@pkgs/room-root-shared-ts/types';
import { Badge, HostBadge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { FriendsArt } from '@pkgs/ui-root-client-ts/illustration';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import type { SpacePerson } from './space-person-view';
import { SpacePersonAvatar, SpacePersonName } from './space-person-view';
import type { SpacePresenceFace } from './space-presence-strip-view';
import { SpaceProbe } from './space-probe';

export type SpaceMemberRow = SpacePresenceFace & {
  readonly isYou: boolean;
  readonly isThisTab: boolean;
  readonly idle: boolean;
  readonly isHost: boolean;
};

export type SpaceMemberRosterViewProps = {
  /** Connected people, in roster order. */
  readonly members: readonly SpaceMemberRow[];
  /** Opens Share, right under the empty list's invitation. */
  readonly onShare?: (() => void) | undefined;
  /**
   * The host removes a guest from here as from Share: given, each guest's
   * row (never the host's or the viewer's own) offers Remove.
   */
  readonly onRemove?: ((person: SpacePerson) => void) | undefined;
};

function SpaceMemberBadges(props: {
  readonly member: SpaceMemberRow;
  readonly onRemove?: ((person: SpacePerson) => void) | undefined;
}): JSX.Element {
  const removable = (): SpacePerson | null =>
    props.onRemove !== undefined && !props.member.isHost && !props.member.isYou
      ? props.member.person
      : null;
  return (
    <StackHorizontal align="center" gap="xs">
      <Show when={props.member.isHost}>
        <HostBadge size="sm" />
      </Show>
      <Show when={props.member.isThisTab}>
        <Badge
          label={<Trans>This device</Trans>}
          intent="neutral"
          tone="subtle"
          size="sm"
        />
      </Show>
      <Show when={removable()} keyed>
        {(person) => (
          <Button
            title={<Trans>Remove</Trans>}
            size="sm"
            intent="neutral"
            variant="outline"
            onClick={() => props.onRemove?.(person)}
            dataSet={{ testid: `space-member-remove-${person.id}` }}
          />
        )}
      </Show>
    </StackHorizontal>
  );
}

function rosterRow(
  member: SpaceMemberRow,
  you: string,
  unnamed: string,
  onRemove?: ((person: SpacePerson) => void) | undefined
): PresenceRosterRow {
  const id = member.actor.id;
  return {
    client: member.actor,
    title: (
      <StackVertical gap="xs" grow>
        {member.isYou ? (
          you
        ) : member.person === null ? (
          unnamed
        ) : (
          <SpacePersonName
            person={member.person}
            lines={3}
            testId={Handles.spaceMemberName(id)}
          />
        )}
        <Show when={member.idle}>
          <StackHorizontal>
            <Badge
              label={<Trans>Idle</Trans>}
              intent="neutral"
              tone="subtle"
              size="sm"
              dataSet={{ testid: Handles.spaceMemberIdle(id) }}
            />
          </StackHorizontal>
        </Show>
      </StackVertical>
    ),
    isYou: member.isYou,
    isThisTab: member.isThisTab,
    idle: member.idle,
    badges: <SpaceMemberBadges member={member} onRemove={onRemove} />,
    dataSet: { testid: Handles.spaceMemberRow(id) },
  };
}

/**
 * People in the space, one row each, with idle / host / you / this-tab
 * badges.
 */
export function SpaceMemberRosterView(
  props: SpaceMemberRosterViewProps
): JSX.Element {
  const { t } = useLingui();
  const rows = createMemo(() =>
    props.members.map((member) =>
      rosterRow(member, t`You`, t`Guest`, props.onRemove)
    )
  );
  const find = (id: string): SpaceMemberRow | undefined =>
    props.members.find((member) => member.actor.id === id);
  const personOf = (actor: RoomActor): SpacePerson | null =>
    find(actor.id)?.person ?? null;
  return (
    <>
      <Show
        when={rows().length > 0}
        fallback={
          <EmptyState
            icon={FriendsArt}
            variant="compact"
            title={<Trans>No one else is here yet</Trans>}
            body={<Trans>Share the space link to invite people.</Trans>}
            action={
              props.onShare === undefined
                ? undefined
                : { label: <Trans>Share</Trans>, onClick: props.onShare }
            }
          />
        }
      >
        <PresenceRosterList
          rows={rows()}
          colorForParticipant={(id) =>
            (find(id)?.color ?? resolveParticipantColor(id)).css
          }
          renderAvatar={(actor, size) => (
            <SpacePersonAvatar person={personOf(actor)} size={size} />
          )}
        />
      </Show>
      <SpaceProbe testId={Handles.spacePresenceCount}>
        {rows().length}
      </SpaceProbe>
    </>
  );
}
