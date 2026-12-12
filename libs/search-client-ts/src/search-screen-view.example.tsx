import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import {
  usernameLabel,
  usernameText,
} from '@libs/moderation-shared-ts/display';
import { markWritten } from '@libs/moderation-shared-ts/user-written';
import { DeviceAvatar } from '@libs/profile-client-ts/device-avatar';
import {
  parseAvatarConfig,
  serializeDefaultAvatarConfig,
} from '@libs/profile-shared-ts/avatar-config';
import type { UserSearchResult } from '@libs/user-search-shared-ts/user-search-types';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import {
  HighlightedText,
  rangesOfMatch,
} from '@pkgs/ui-root-client-ts/highlighted-text';
import { CheckIcon, UserPlusIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuList } from '@pkgs/ui-root-client-ts/menu-list';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createSignal, For, Match, Show, Switch } from 'solid-js';

export function storyResult(
  suffix: string,
  username: string,
  options: { readonly synced?: boolean } = {}
): UserSearchResult {
  const userId = `5a1e0000-0000-4000-8000-0000000000${suffix}`;
  return {
    userId,
    username: markWritten('username', username),
    avatarConfig:
      options.synced === false ? null : serializeDefaultAvatarConfig(userId),
  };
}

type StoryRelation = 'add' | 'friends' | 'requested' | 'incoming';

const STORY_RELATIONS: Readonly<Record<string, StoryRelation>> = {
  jordan: 'incoming',
  jordan_plays: 'friends',
  jordy: 'requested',
};

function StoryRelationPill(props: { readonly username: string }): JSX.Element {
  const relation = (): StoryRelation =>
    STORY_RELATIONS[props.username] ?? 'add';
  return (
    <Switch>
      <Match when={relation() === 'incoming'}>
        <StackHorizontal gap="sm">
          <Button
            title="Accept"
            variant="solid"
            size="sm"
            onClick={() => undefined}
          />
          <Button
            title="Decline"
            intent="neutral"
            variant="outline"
            size="sm"
            onClick={() => undefined}
          />
        </StackHorizontal>
      </Match>
      <Match when={relation() === 'friends'}>
        <StackHorizontal align="center" gap="xs">
          <CheckIcon size="sm" tone="success" />
          <Text variant="label" tone="success">
            Friends
          </Text>
        </StackHorizontal>
      </Match>
      <Match when={relation() === 'requested'}>
        <Button
          title="Cancel request"
          intent="neutral"
          variant="outline"
          size="sm"
          onClick={() => undefined}
        />
      </Match>
      <Match when={relation() === 'add'}>
        <Button
          title="Add friend"
          intent="neutral"
          variant="outline"
          size="sm"
          icon={UserPlusIcon}
          onClick={() => undefined}
        />
      </Match>
    </Switch>
  );
}

export function StoryUserRow(props: {
  readonly user: UserSearchResult;
  readonly query: string;
}): JSX.Element {
  const moderation = useModeration();
  const handle = () =>
    usernameText(moderation(), props.user.username, props.user.userId);
  const name = (): string => `@${handle()}`;
  const ranges = () => rangesOfMatch(name(), props.query);
  return (
    <StackHorizontal align="center" gap="sm" paddingY="sm">
      <DeviceAvatar
        avatarConfig={parseAvatarConfig(props.user.avatarConfig)}
        seedFallback={props.user.userId}
        name={handle()}
        size="md"
      />
      <StackVertical grow shrink gap="xs">
        <Show
          when={ranges().length > 0}
          fallback={
            <P variant="body" lines={1}>
              {name()}
            </P>
          }
        >
          <HighlightedText
            text={name()}
            ranges={ranges()}
            variant="body"
            boldVariant="bodyBold"
            numberOfLines={1}
          />
        </Show>
        <Show when={STORY_RELATIONS[handle()] === 'requested'}>
          <Badge label="Request sent" intent="info" />
        </Show>
        <Show when={STORY_RELATIONS[handle()] === 'incoming'}>
          <Badge label="Asked you" intent="info" />
        </Show>
      </StackVertical>
      <StoryRelationPill username={handle()} />
    </StackHorizontal>
  );
}

const STORY_REQUESTERS = [
  storyResult('10', 'jordan'),
  storyResult('12', 'riley_k'),
];

function StoryRequesterRow(props: {
  readonly person: UserSearchResult;
}): JSX.Element {
  const moderation = useModeration();
  const handle = () =>
    usernameText(moderation(), props.person.username, props.person.userId);
  return (
    <MenuRow
      leading={
        <DeviceAvatar
          avatarConfig={parseAvatarConfig(props.person.avatarConfig)}
          seedFallback={props.person.userId}
          name={handle()}
          size="sm"
        />
      }
      title={`@${handle()}`}
      caption="Wants to be friends"
      onClick={() => undefined}
    />
  );
}

const STORY_SUGGESTIONS = [
  { person: storyResult('20', 'quinn'), why: '4 mutual friends' },
  { person: storyResult('21', 'dana_r'), why: 'Played together' },
  { person: storyResult('22', 'lee_wins'), why: 'Plays Chess' },
];

export function StorySuggestions(): JSX.Element {
  const moderation = useModeration();
  const handle = (person: UserSearchResult): string =>
    usernameLabel(moderation(), person.username, person.userId);
  return (
    <StackVertical gap="sm">
      <H2 size="subtitle">People you may know</H2>
      <MenuList>
        <For each={STORY_SUGGESTIONS}>
          {(each) => (
            <MenuRow
              leading={
                <DeviceAvatar
                  avatarConfig={parseAvatarConfig(each.person.avatarConfig)}
                  seedFallback={each.person.userId}
                  name={handle(each.person)}
                  size="md"
                />
              }
              title={handle(each.person)}
              caption={each.why}
              hideChevron
              onClick={() => undefined}
              accessory={
                <Button
                  title="Add friend"
                  intent="neutral"
                  variant="outline"
                  size="sm"
                  icon={UserPlusIcon}
                  onClick={() => undefined}
                />
              }
            />
          )}
        </For>
      </MenuList>
    </StackVertical>
  );
}

export function StoryRequestsAside(): JSX.Element {
  return (
    <MenuSection
      title="Friend requests"
      footer="You sent 1 request that is still waiting."
    >
      <For each={STORY_REQUESTERS}>
        {(person) => <StoryRequesterRow person={person} />}
      </For>
    </MenuSection>
  );
}

export function StoryRequestsEntry(): JSX.Element {
  const [expanded, setExpanded] = createSignal(false);
  return (
    <MenuList>
      <MenuRow
        title="Friend requests"
        value={
          <Badge
            label={String(STORY_REQUESTERS.length)}
            intent="brand"
            tone="solid"
            size="sm"
          />
        }
        expanded={expanded()}
        onClick={() => setExpanded((now) => !now)}
      />
      <Show when={expanded()}>
        <For each={STORY_REQUESTERS}>
          {(person) => <StoryRequesterRow person={person} />}
        </For>
      </Show>
    </MenuList>
  );
}
