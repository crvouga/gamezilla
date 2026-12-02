import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import { redo, undo } from 'prosemirror-history';
import type { Command } from 'prosemirror-state';
import { For } from 'solid-js';
import { editorFormats } from '../editor-commands';
import { IconButton } from '../icon-button/index';
import {
  BoldIcon,
  CodeIcon,
  Heading2Icon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  PilcrowIcon,
  QuoteIcon,
  RedoIcon,
  UndoIcon,
} from '../icons';

const formatIcons = [
  BoldIcon,
  ItalicIcon,
  Heading2Icon,
  PilcrowIcon,
  ListIcon,
  ListOrderedIcon,
  QuoteIcon,
  CodeIcon,
];

type ToolbarButtonProps = {
  label: JSX.Element;
  disabled: boolean;
  dataSet?: ComponentDataSet | undefined;
  onClick: () => void;
  children: JSX.Element;
};

function ToolbarButton(props: ToolbarButtonProps): JSX.Element {
  return (
    <IconButton
      label={props.label}
      size="xs"
      disabled={props.disabled}
      tooltip="default"
      tooltipFloating
      tooltipPlacement="top"
      dataSet={props.dataSet}
      onClick={props.onClick}
    >
      {props.children}
    </IconButton>
  );
}

function FormatButtons(props: {
  disabled: boolean;
  run: (command: Command) => void;
}): JSX.Element {
  return (
    <For each={editorFormats}>
      {(format, index) => {
        const FormatIcon = dynamic(() => formatIcons[index()] ?? CodeIcon);
        return (
          <ToolbarButton
            label={format.label}
            disabled={props.disabled}
            dataSet={{ testid: `editor-${format.id}` }}
            onClick={() => props.run(format.command)}
          >
            <FormatIcon size="sm" />
          </ToolbarButton>
        );
      }}
    </For>
  );
}

/**
 * Markdown formatting and history actions. The editor supplies commands and availability; disabled actions cannot modify the document.
 */
export function EditorToolbar(props: {
  disabled: boolean;
  run: (command: Command) => void;
  saveSelection: () => void;
  link: () => void;
}): JSX.Element {
  return (
    <div
      class="box flex-row shrink-0 items-center border-y border-border px-1 overflow-x-auto"
      role="group"
      aria-label="Text formatting"
      data-component="MarkdownEditorToolbar"
      onPointerDown={() => props.saveSelection()}
    >
      <FormatButtons disabled={props.disabled} run={props.run} />
      <ToolbarButton
        label="Insert link"
        disabled={props.disabled}
        onClick={props.link}
      >
        <LinkIcon size="sm" />
      </ToolbarButton>
      <ToolbarButton
        label="Undo (⌘/Ctrl+Z)"
        disabled={props.disabled}
        onClick={() => props.run(undo)}
      >
        <UndoIcon size="sm" />
      </ToolbarButton>
      <ToolbarButton
        label="Redo (⌘/Ctrl+Shift+Z)"
        disabled={props.disabled}
        onClick={() => props.run(redo)}
      >
        <RedoIcon size="sm" />
      </ToolbarButton>
    </div>
  );
}
