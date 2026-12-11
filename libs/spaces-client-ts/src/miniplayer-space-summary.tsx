import { Plural } from '@pkgs/lingui-solid-client-ts/macro';
import { AbsentWhilePending } from '@pkgs/ui-root-client-ts/absent-while-pending';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

import { SpaceHostNameText } from './space-host-name-text';
import { SpaceMarkView } from './space-mark';
import { useOpenSpacePeople } from './use-open-space-presence';
import { useSpaceDisplayTitle } from './use-space-display-title';

export type MiniplayerSpaceSummaryProps = {
  spaceId: string;
};

export type MiniplayerSpaceSummaryViewProps = {
  readonly spaceId: string;
  readonly title: string;
  /** Who hosts it, as one caption line. */
  readonly host: JSX.Element;
  /** How many people are there; `null` while this device cannot tell. */
  readonly peopleCount: number | null;
};

/**
 * One live space at a glance inside the miniplayer and its sheet: the
 * space's own mark, its title, then who hosts it and how many people are
 * there: the people its People list counts. A device that is not in touch
 * with the space (a guest who stepped out of it) gives no number.
 */
export function MiniplayerSpaceSummaryView(
  props: MiniplayerSpaceSummaryViewProps
): JSX.Element {
  return (
    <StackHorizontal grow align="center" gap="md">
      <SpaceMarkView spaceId={props.spaceId} title={props.title} />
      <StackVertical grow>
        <Text variant="bodyBold" lines={1}>
          {props.title}
        </Text>
        <StackHorizontal align="center" gap="sm">
          <StackVertical shrink>{props.host}</StackVertical>
          <Show
            when={props.peopleCount !== null && props.peopleCount > 0}
            fallback={<AbsentWhilePending reason="unknown-until-arrival" />}
          >
            <StackVertical>
              <P variant="caption" lines={1}>
                <Plural
                  value={props.peopleCount ?? 0}
                  one="# person here"
                  other="# people here"
                />
              </P>
            </StackVertical>
          </Show>
        </StackHorizontal>
      </StackVertical>
    </StackHorizontal>
  );
}

/** {@link MiniplayerSpaceSummaryView} for a synced space. */
export function MiniplayerSpaceSummary(
  props: MiniplayerSpaceSummaryProps
): JSX.Element {
  const presence = useOpenSpacePeople(() => props.spaceId);
  const title = useSpaceDisplayTitle(() => props.spaceId);
  return (
    <MiniplayerSpaceSummaryView
      spaceId={props.spaceId}
      title={title()}
      host={
        <SpaceHostNameText
          spaceId={props.spaceId}
          variant="caption"
          numberOfLines={1}
        />
      }
      peopleCount={presence.isLoading() ? null : presence.people().length}
    />
  );
}
