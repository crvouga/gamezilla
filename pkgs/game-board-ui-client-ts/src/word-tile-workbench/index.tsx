import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { onSettled } from 'solid-js';
import styles from './word-tile-workbench.module.css';

/** Word editing actions and full-width feedback, with clearance for session history. */
export function WordTileWorkbench(props: {
  children: JSX.Element;
}): JSX.Element {
  return (
    <div
      class={styles['workbench']}
      {...dataAttrs({ component: 'WordTileWorkbench' })}
    >
      {props.children}
    </div>
  );
}

/** Disjoint full-sized blank-letter choices; typing a letter chooses it directly. */
export function WordTileLetterChoices(props: {
  label: string;
  onLetter?: (letter: string) => void;
  children: JSX.Element;
}): JSX.Element {
  const cue = useUiCue();
  let root: HTMLDivElement | undefined;
  const chooseKey = (event: KeyboardEvent): void => {
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      !/^[a-z]$/i.test(event.key)
    )
      return;
    event.preventDefault();
    cue('choose');
    props.onLetter?.(event.key.toUpperCase());
  };
  onSettled(() => {
    const previous = document.activeElement;
    const buttons = root?.querySelectorAll('button');
    for (const button of buttons ?? [])
      button.addEventListener('keydown', chooseKey);
    root
      ?.querySelector<HTMLButtonElement>('button')
      ?.focus({ preventScroll: true });
    return () => {
      for (const button of buttons ?? [])
        button.removeEventListener('keydown', chooseKey);
      if (
        root?.contains(document.activeElement) &&
        previous instanceof HTMLElement &&
        previous.isConnected
      )
        previous.focus({ preventScroll: true });
    };
  });
  return (
    <div
      ref={root}
      class={styles['letters']}
      role="group"
      aria-label={props.label}
      {...dataAttrs({ component: 'WordTileLetterChoices' })}
    >
      {props.children}
    </div>
  );
}

export { WordTileBlankContext } from './word-tile-blank-context';
export { WordTileWorkspace } from './word-tile-workspace';
