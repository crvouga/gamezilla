import { Plural } from '@pkgs/lingui-solid-client-ts/macro';
import { AbsentWhilePending } from '@pkgs/ui-root-client-ts/absent-while-pending';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

import { SpaceHostNameText } from './space-host-name-text';
import { SpaceMark } from './space-mark';
import { SpaceTitleText } from './space-title-text';
import { useOpenSpacePeople } from './use-open-space-presence';

export type MiniplayerSpaceSummaryProps = {
  spaceId: string;
};

/**
 * One live space at a glance inside the miniplayer and its sheet: the
 * space's own mark, its title, then who hosts it and how many people are
 * there: the people its People list counts. A device that is not in touch
 * with the space (a guest who stepped out of it) gives no number.
 */
export function MiniplayerSpaceSummary(
  props: MiniplayerSpaceSummaryProps
): JSX.Element {
  const presence = useOpenSpacePeople(() => props.spaceId);
  const count = (): number => presence.people().length;
  return (
    <StackHorizontal grow align="center" gap="md">
      <SpaceMark spaceId={props.spaceId} />
      <StackVertical grow>
        <SpaceTitleText spaceId={props.spaceId} variant="bodyBold" lines={1} />
        <StackHorizontal align="center" gap="sm">
          <StackVertical shrink>
            <SpaceHostNameText
              spaceId={props.spaceId}
              variant="caption"
              numberOfLines={1}
            />
          </StackVertical>
          <Show
            when={!presence.isLoading() && count() > 0}
            fallback={<AbsentWhilePending reason="unknown-until-arrival" />}
          >
            <StackVertical>
              <P variant="caption" lines={1}>
                <Plural
                  value={count()}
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
