import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { SegmentedControl } from '../segmented-control/index';
import { useLayoutMode } from '../use-layout-mode';

export type InspectionTool = {
  readonly key: string;
  readonly label: string;
  readonly content: JSX.Element;
};

export type InspectionWorkspaceProps = {
  readonly primary: JSX.Element;
  readonly primaryLabel: string;
  readonly tools: readonly InspectionTool[];
  readonly toolsLabel: string;
  readonly selected: string;
  readonly onSelect: (key: string) => void;
  readonly dataSet?: ComponentDataSet;
};

type InspectionSidebarProps = Pick<
  InspectionWorkspaceProps,
  'primary' | 'primaryLabel' | 'tools' | 'toolsLabel' | 'selected' | 'onSelect'
> & { readonly wide: boolean };

function InspectionSidebar(props: InspectionSidebarProps) {
  const selectedTool = () =>
    props.tools.find((tool) => tool.key === props.selected) ?? props.tools[0];
  const primaryVisible = () =>
    props.wide || !props.tools.some((tool) => tool.key === props.selected);
  const activeSegment = () => {
    if (props.wide) return selectedTool()?.key ?? '';
    return primaryVisible() ? 'primary' : props.selected;
  };
  const segments = () => [
    ...(!props.wide ? [{ key: 'primary', label: props.primaryLabel }] : []),
    ...props.tools.map((tool) => ({ key: tool.key, label: tool.label })),
  ];
  return (
    <div
      class={[
        'box min-h-0 min-w-0 gap-3',
        { 'w-80 shrink-0': props.wide, 'flex-1': !props.wide },
      ]}
    >
      <SegmentedControl
        aria-label={props.toolsLabel}
        segments={segments()}
        selected={activeSegment()}
        onSelect={props.onSelect}
      />
      <For each={props.tools}>
        {(tool) => (
          <Show
            when={
              selectedTool()?.key === tool.key &&
              (props.wide || !primaryVisible())
            }
          >
            <InspectionPane label={tool.label} content={tool.content} scroll />
          </Show>
        )}
      </For>
      <Show when={!props.wide && primaryVisible()}>
        <InspectionPane label={props.primaryLabel} content={props.primary} />
      </Show>
    </div>
  );
}

/** A primary surface with inspection tools; compact screens select one pane at a time. */
export function InspectionWorkspace(props: InspectionWorkspaceProps) {
  const mode = useLayoutMode();
  const wide = () => mode() === 'wide';
  return (
    <div
      class={['box flex-1 min-h-0 min-w-0 gap-4', { 'flex-row': wide() }]}
      {...dataAttrs({ component: 'InspectionWorkspace', ...props.dataSet })}
    >
      <Show when={props.tools.length > 0}>
        <InspectionSidebar
          wide={wide()}
          primary={props.primary}
          primaryLabel={props.primaryLabel}
          tools={props.tools}
          toolsLabel={props.toolsLabel}
          selected={props.selected}
          onSelect={props.onSelect}
        />
      </Show>
      <Show when={wide() || props.tools.length === 0}>
        <InspectionPane label={props.primaryLabel} content={props.primary} />
      </Show>
    </div>
  );
}

function InspectionPane(props: {
  label: string;
  content: JSX.Element;
  scroll?: boolean;
}) {
  return (
    <section
      aria-label={props.label}
      class={[
        'box flex-1 min-h-0 min-w-0',
        {
          'overflow-auto': props.scroll === true,
          'overflow-hidden': props.scroll !== true,
        },
      ]}
    >
      {props.content}
    </section>
  );
}
