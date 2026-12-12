import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import {
  puzzleTitleText,
  spaceTitleText,
  usernameText,
} from '@libs/moderation-shared-ts/display';
import type { AppModeration } from '@libs/moderation-shared-ts/policy';
import type { ActivityFeedItem } from '@libs/profile-shared-ts/social-result-queries';
import { Plural, Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextLink } from '@pkgs/ui-root-client-ts/text-link';
import type { JSX } from '@solidjs/web';
import { For, Match, Switch } from 'solid-js';
import type { ActivityCluster } from './social-activity-timeline';

export type ActivityArt = {
  readonly game?: ((gameId: string) => JSX.Element) | undefined;
  readonly user?:
    | ((userId: string, name: string | null) => JSX.Element)
    | undefined;
};

function formatSlugLabel(slug: string | null): string | null {
  if (slug === null) return null;
  const spaced = slug.replace(/[-_]+/g, ' ').trim();
  if (spaced.length === 0) return null;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function itemTitle(
  moderation: AppModeration,
  item: ActivityFeedItem
): string | null {
  return puzzleTitleText(
    moderation,
    item.kind === 'lesson' ? formatSlugLabel(item.lessonId) : item.puzzleTitle,
    item.id
  );
}

function gameLabel(
  moderation: AppModeration,
  item: ActivityFeedItem
): string | null {
  return puzzleTitleText(moderation, formatSlugLabel(item.gameId), item.id);
}

function SoloCaption(props: {
  readonly cluster: ActivityCluster;
}): JSX.Element {
  const moderation = useModeration();
  const text = () => {
    const titles = props.cluster.items.flatMap((item) => {
      const title = itemTitle(moderation(), item);
      return title === null ? [] : [title];
    });
    const game = gameLabel(moderation(), props.cluster.lead);
    return [game, titles.join(', ')].filter((part) => part).join(' · ');
  };
  return <>{text()}</>;
}

function MatchCaption(props: {
  readonly cluster: ActivityCluster;
}): JSX.Element {
  const { t } = useLingui();
  const moderation = useModeration();
  const text = () => {
    const wins = props.cluster.items.filter(
      (item) => item.matchResult === 'won'
    ).length;
    const game = gameLabel(moderation(), props.cluster.lead);
    return [game, wins > 0 ? t`${wins} won` : null]
      .filter((part) => part)
      .join(' · ');
  };
  return <>{text()}</>;
}

function LinkList(props: {
  readonly links: readonly { readonly href: string; readonly label: string }[];
}): JSX.Element {
  return (
    <For each={props.links}>
      {(link, index) => (
        <>
          {index() > 0 ? ', ' : ''}
          <TextLink href={link.href}>{link.label}</TextLink>
        </>
      )}
    </For>
  );
}

function friendLinks(moderation: AppModeration, cluster: ActivityCluster) {
  return cluster.items.flatMap((item) => {
    const id = item.relatedUserId;
    if (id === null) return [];
    const name = usernameText(moderation, item.relatedUsername, id);
    return [{ href: `/profile/user/${id}`, label: name || id }];
  });
}

function spaceLinks(
  moderation: AppModeration,
  cluster: ActivityCluster,
  fallback: string
) {
  return cluster.items.flatMap((item) => {
    const id = item.spaceId;
    if (id === null) return [];
    const title = spaceTitleText(moderation, item.spaceTitle, id);
    return [{ href: `/space/${id}`, label: title ?? fallback }];
  });
}

function ClusterCaption(props: {
  readonly cluster: ActivityCluster;
}): JSX.Element {
  const { t } = useLingui();
  const moderation = useModeration();
  const kind = () => props.cluster.lead.kind;
  return (
    <Switch>
      <Match when={kind() === 'friendship'}>
        <LinkList links={friendLinks(moderation(), props.cluster)} />
      </Match>
      <Match when={kind() === 'space' || kind() === 'space_joined'}>
        <LinkList links={spaceLinks(moderation(), props.cluster, t`Space`)} />
      </Match>
      <Match when={kind() === 'match'}>
        <MatchCaption cluster={props.cluster} />
      </Match>
      <Match
        when={
          kind() === 'lesson' || kind() === 'puzzle' || kind() === 'publication'
        }
      >
        <SoloCaption cluster={props.cluster} />
      </Match>
    </Switch>
  );
}

function ClusterHeadline(props: {
  readonly cluster: ActivityCluster;
}): JSX.Element {
  const count = () => props.cluster.items.length;
  return (
    <Switch>
      <Match when={props.cluster.lead.kind === 'joined'}>
        <Trans>Joined the community</Trans>
      </Match>
      <Match when={props.cluster.lead.kind === 'puzzle'}>
        <Plural value={count()} _1="Solved a puzzle" other="Solved # puzzles" />
      </Match>
      <Match when={props.cluster.lead.kind === 'lesson'}>
        <Plural
          value={count()}
          _1="Completed a lesson"
          other="Completed # lessons"
        />
      </Match>
      <Match when={props.cluster.lead.kind === 'publication'}>
        <Plural
          value={count()}
          _1="Published a puzzle"
          other="Published # puzzles"
        />
      </Match>
      <Match when={props.cluster.lead.kind === 'match'}>
        <Plural value={count()} _1="Played a match" other="Played # matches" />
      </Match>
      <Match when={props.cluster.lead.kind === 'friendship'}>
        <Plural
          value={count()}
          _1="Made a new friend"
          other="Made # new friends"
        />
      </Match>
      <Match when={props.cluster.lead.kind === 'space'}>
        <Plural value={count()} _1="Opened a space" other="Opened # spaces" />
      </Match>
      <Match when={props.cluster.lead.kind === 'space_joined'}>
        <Plural value={count()} _1="Joined a space" other="Joined # spaces" />
      </Match>
    </Switch>
  );
}

function ClusterArt(props: {
  readonly cluster: ActivityCluster;
  readonly art: ActivityArt;
}): JSX.Element {
  const moderation = useModeration();
  const lead = () => props.cluster.lead;
  const relatedName = () =>
    usernameText(
      moderation(),
      lead().relatedUsername,
      lead().relatedUserId ?? ''
    ) || null;
  return (
    <Switch>
      <Match when={lead().gameId !== null && props.art.game}>
        {(game) => game()(lead().gameId ?? '')}
      </Match>
      <Match
        when={
          lead().kind === 'friendship' &&
          lead().relatedUserId !== null &&
          props.art.user
        }
      >
        {(user) => user()(lead().relatedUserId ?? '', relatedName())}
      </Match>
    </Switch>
  );
}

export function ActivityClusterBody(props: {
  readonly cluster: ActivityCluster;
  readonly art: ActivityArt;
}): JSX.Element {
  return (
    <StackHorizontal gap="sm" align="center">
      <ClusterArt cluster={props.cluster} art={props.art} />
      <StackVertical gap="xs" grow>
        <P variant="body">
          <ClusterHeadline cluster={props.cluster} />
        </P>
        <P variant="caption" tone="secondary">
          <ClusterCaption cluster={props.cluster} />
        </P>
      </StackVertical>
    </StackHorizontal>
  );
}
