import { componentId } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';

export type NameTextProps = {
  /** The name, shown in full. */
  readonly name: string;
};

export type NameRun = { readonly text: string; readonly breakAfter: boolean };

export function nameBreakRuns(name: string): readonly NameRun[] {
  const runs = name.match(/[^_.-]*[_.-]+|[^_.-]+$/g) ?? [name];
  return runs.map((text, index) => ({
    text,
    breakAfter: index < runs.length - 1,
  }));
}

/** A name that wraps after `_`, `.` or `-` before breaking mid-word. */
export function NameText(props: NameTextProps): JSX.Element {
  const runs = createMemo(() => nameBreakRuns(props.name));
  return (
    <span title={props.name} data-component={componentId('NameText')}>
      <For keyed={false} each={runs()}>
        {(run) => (
          <>
            {run().text}
            <Show when={run().breakAfter}>
              <wbr />
            </Show>
          </>
        )}
      </For>
    </span>
  );
}
