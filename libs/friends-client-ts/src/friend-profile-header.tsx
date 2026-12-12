import type { FriendProfile } from '@libs/friends-shared-ts/friends-types';
import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { usernameLabel } from '@libs/moderation-shared-ts/display';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { dateTimeFormat } from '@pkgs/intl-format-client-ts/intl-format';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';

const LONG_HANDLE = 16;

function useMonthLabel(at: () => string | null): () => string | null {
  const { i18n } = useLingui();
  return () => {
    const value = at();
    const date = value === null ? null : new Date(value);
    if (date === null || Number.isNaN(date.getTime())) return null;
    return dateTimeFormat(i18n().locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  };
}

/**
 * Another person's name, the words beside their picture: the handle, the
 * name they go by, and when they joined (or, live, the room they are in).
 */
export function FriendProfileHeader(props: {
  readonly profile: FriendProfile;
  readonly displayName?: string | null | undefined;
  readonly joinedAt?: string | null | undefined;
  /** What they are doing now, under the name. */
  readonly status?: JSX.Element | undefined;
}): JSX.Element {
  const moderation = useModeration();
  const handle = createMemo(() => {
    const label = usernameLabel(
      moderation(),
      props.profile.username,
      props.profile.userId
    );
    return label.length > 0 ? label : props.profile.userId.slice(0, 8);
  });
  const joined = useMonthLabel(() => props.joinedAt ?? null);

  return (
    <>
      <H2
        size={handle().length > LONG_HANDLE ? 'subtitle' : 'title'}
        align="start"
        testId={Handles.friendUserUsername}
      >
        <Text variant="inherit" wrap="break">
          {handle()}
        </Text>
      </H2>
      <Show when={props.displayName}>
        {(name) => (
          <P variant="label" tone="secondary" lines={1}>
            {name()}
          </P>
        )}
      </Show>
      <Show when={joined()}>
        {(month) => (
          <P variant="caption" tone="secondary">
            <Trans>Joined {month()}</Trans>
          </P>
        )}
      </Show>
      {props.status}
    </>
  );
}
