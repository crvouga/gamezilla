import type { MarkdownEditorCommand } from '@pkgs/ui-root-shared-ts/markdown-editor-types';
import type { Accessor, Setter } from 'solid-js';
import type { EditorSuggestion } from './editor-suggestions';

type SuggestionKeyOptions = {
  suggestion: Accessor<EditorSuggestion | null>;
  selected: Accessor<number>;
  setSelected: Setter<number>;
  choose: (command: MarkdownEditorCommand) => void;
  dismiss: (match: EditorSuggestion) => void;
  submit: () => void;
};

const SUGGESTION_KEYS: readonly string[] = [
  'ArrowDown',
  'ArrowUp',
  'Enter',
  'Tab',
  'Escape',
];

function cycleIndex(index: number, step: number, length: number): number {
  return (index + step + length) % length;
}

function applySuggestionKey(
  options: SuggestionKeyOptions,
  match: EditorSuggestion,
  key: string
): void {
  if (key === 'Escape') {
    options.dismiss(match);
    return;
  }
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const step = key === 'ArrowDown' ? 1 : -1;
    options.setSelected((index) =>
      cycleIndex(index, step, match.commands.length)
    );
    return;
  }
  const command = match.commands[options.selected()];
  if (command) options.choose(command);
}

export function suggestionKeyHandler(options: SuggestionKeyOptions) {
  return (event: KeyboardEvent): boolean => {
    if (event.isComposing) return false;
    const match = options.suggestion();
    if (match && SUGGESTION_KEYS.includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      applySuggestionKey(options, match, event.key);
      return true;
    }
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      options.submit();
      return true;
    }
    return false;
  };
}
