import { Handles } from '@libs/test-ids-shared-ts/handles';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';

/** Presence observations for the harness, outside the visible interface. */
export function SpacePresenceMarkers(props: {
  /** The observations can be told yet. */
  readonly known: boolean;
  readonly activity: string;
  readonly people: readonly string[];
  readonly idle: readonly string[];
}): JSX.Element {
  return (
    <Show when={props.known}>
      <StackVertical hidden aria-hidden>
        <Text testId={Handles.spaceOwnActivity}>{props.activity}</Text>
        <For each={props.people}>
          {(id) => <Text testId={Handles.spacePerson(id)}>1</Text>}
        </For>
        <For each={props.idle}>
          {(id) => <Text testId={Handles.spaceMemberIdle(id)}>1</Text>}
        </For>
      </StackVertical>
    </Show>
  );
}
