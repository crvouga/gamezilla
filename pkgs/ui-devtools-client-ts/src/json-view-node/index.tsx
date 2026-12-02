import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { JsonValueKind } from '@pkgs/ui-devtools-shared-ts/json-view-logic';
import {
  containerBrackets,
  containerCount,
  formatContainerSummary,
  formatLeafPreview,
  isContainer,
  stringifyForCopy,
} from '@pkgs/ui-devtools-shared-ts/json-view-logic';
import { ChevronRightIcon, CopyIcon } from '@pkgs/ui-root-client-ts/icons';
import type { ColorTokenName } from '@pkgs/ui-root-shared-ts/colors-types';
import { colorVar } from '@pkgs/ui-root-shared-ts/document-palette';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { TreeItem, TreeItemLabel } from '@ui-sdk/solid/tree';
import { Show } from 'solid-js';
import styles from '../json-view/json-view.module.css';
import type { JsonCloseRow, JsonNodeRow } from './flat-rows';

const INDENT_PX = 14;
const ROW_PAD_Y = 2;

const VALUE_COLORS: Record<JsonValueKind, ColorTokenName> = {
  string: 'success',
  number: 'info',
  bigint: 'info',
  boolean: 'warning',
  null: 'textSecondary',
  undefined: 'textSecondary',
  array: 'text',
  object: 'text',
  function: 'destructive',
  symbol: 'destructive',
  date: 'tint',
  error: 'destructive',
  circular: 'destructive',
  unknown: 'textSecondary',
};

export type JsonViewCopy = (text: string) => Promise<void>;

export function JsonViewRow(props: {
  row: JsonNodeRow;
  copy: JsonViewCopy | undefined;
}): JSX.Element {
  const expandable = () => isContainer(props.row.valueKind);
  return (
    <TreeItem
      class="box"
      value={props.row.treeValue}
      branch={expandable()}
      label={props.row.label}
      aria-label={props.row.label}
    >
      {(state) => (
        <NodeRow
          nodeKey={props.row.nodeKey}
          value={props.row.content}
          kind={props.row.valueKind}
          depth={props.row.depth}
          expandable={expandable()}
          expanded={state.expanded}
          copy={props.copy}
        />
      )}
    </TreeItem>
  );
}

function rowStyle(depth: number): JSX.CSSProperties {
  return {
    'flex-direction': 'row',
    'align-items': 'flex-start',
    'padding-top': `${ROW_PAD_Y}px`,
    'padding-bottom': `${ROW_PAD_Y}px`,
    'padding-left': `${depth * INDENT_PX}px`,
    gap: '4px',
    'flex-grow': 1,
    'min-width': 0,
  };
}

function NodeRow(props: {
  nodeKey: string | number | null;
  value: unknown;
  kind: JsonValueKind;
  depth: number;
  expandable: boolean;
  expanded: boolean;
  copy: JsonViewCopy | undefined;
}): JSX.Element {
  const content = () => (
    <>
      <Chevron expandable={props.expandable} expanded={props.expanded} />
      <KeyLabel nodeKey={props.nodeKey} />
      <ValueOrSummary
        value={props.value}
        kind={props.kind}
        expanded={props.expanded}
        expandable={props.expandable}
      />
    </>
  );
  return (
    <div class="box flex-row items-start">
      <Show
        when={props.expandable}
        fallback={
          <TreeItemLabel class="box" style={rowStyle(props.depth)}>
            {content()}
          </TreeItemLabel>
        }
      >
        <TreeItemLabel
          render={(attrs) => <button {...attrs} type="button" tabindex="-1" />}
          class="clickable text-left"
          style={rowStyle(props.depth)}
          aria-expanded={props.expanded ? 'true' : 'false'}
        >
          {content()}
        </TreeItemLabel>
      </Show>
      <Show when={props.copy}>
        {(copy) => <CopyValueButton value={props.value} copy={copy()} />}
      </Show>
    </div>
  );
}

export function JsonViewCloseRow(props: { row: JsonCloseRow }): JSX.Element {
  return (
    <div
      class="box"
      style={{
        'padding-left': `${props.row.depth * INDENT_PX}px`,
        'padding-top': `${ROW_PAD_Y}px`,
        'padding-bottom': `${ROW_PAD_Y}px`,
      }}
    >
      <code class="text textMono text-text-secondary">
        {containerBrackets(props.row.valueKind).close}
      </code>
    </div>
  );
}

function Chevron(props: {
  expandable: boolean;
  expanded: boolean;
}): JSX.Element {
  return (
    <Show when={props.expandable} fallback={<div class="box w-4" />}>
      <div
        class={`box w-4 h-5 items-center justify-center ${styles['chevron'] ?? ''}`}
        data-expanded={props.expanded ? 'true' : 'false'}
      >
        <ChevronRightIcon size="xs" />
      </div>
    </Show>
  );
}

function KeyLabel(props: { nodeKey: string | number | null }): JSX.Element {
  const label = () => {
    const key = props.nodeKey;
    if (key === null) return '';
    return typeof key === 'number'
      ? `${key.toString()}: `
      : `${JSON.stringify(key)}: `;
  };
  return (
    <Show when={props.nodeKey !== null}>
      <code class="text textMono text-text">{label()}</code>
    </Show>
  );
}

function ValueOrSummary(props: {
  value: unknown;
  kind: JsonValueKind;
  expanded: boolean;
  expandable: boolean;
}): JSX.Element {
  const brackets = () => containerBrackets(props.kind);
  return (
    <Show
      when={props.expandable}
      fallback={
        <code
          class="text textMono flex-1 min-w-0"
          style={{ color: colorVar(VALUE_COLORS[props.kind]) }}
        >
          {formatLeafPreview(props.value, props.kind)}
        </code>
      }
    >
      <Show
        when={props.expanded}
        fallback={
          <div class="box flex-row items-center flex-1 gap-2 flex-wrap">
            <code class="text textMono text-text-secondary">
              {`${brackets().open}${brackets().close}`}
            </code>
            <p class="text textCaption text-text-secondary">
              {formatContainerSummary(
                containerCount(props.value, props.kind),
                props.kind
              )}
            </p>
          </div>
        }
      >
        <code class="text textMono text-text-secondary flex-1">
          {brackets().open}
        </code>
      </Show>
    </Show>
  );
}

function CopyValueButton(props: {
  value: unknown;
  copy: JsonViewCopy;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <SdkButton
      class="clickable clickableOpacity w-5 h-5 items-center justify-center opacity-muted shrink-0"
      type="button"
      aria-label={t`Copy value`}
      onClick={() => {
        void props.copy(stringifyForCopy(props.value));
      }}
    >
      <CopyIcon size="xs" />
    </SdkButton>
  );
}
