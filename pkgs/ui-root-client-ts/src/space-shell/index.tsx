/** @jsxImportSource @solidjs/web */

import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { SpaceBar } from '../space-bar/index';
import type { SpacePersonCapability } from '../space-person-actions';
import type { SpaceRole } from '../space-types';
import { ToastStack } from '../toast-stack/index';
import { useLayoutMode } from '../use-layout-mode';
import styles from './space-shell.module.css';

/**
 * The `data-testid` of each row-1 control, so harness bindings keep their
 * handles whichever screen draws the shell.
 */
export type SpaceShellTestIds = {
  back?: string | undefined;
  /** The screen's title (the `h1`). */
  title?: string | undefined;
  name?: string | undefined;
  people?: string | undefined;
  settings?: string | undefined;
  leave?: string | undefined;
  end?: string | undefined;
  minimize?: string | undefined;
};

/** Row 1 of a space and what it opens, the same on every space screen. */
export type SpaceShellChrome = {
  /** The space's name: the title of a screen that names nothing itself. */
  spaceName: string;
  /**
   * What this screen is, in row 1: `Choose game`, `Chess`, `Game history`.
   * It changes with the screen; the space's name stands in when unset.
   */
  title?: string | undefined;
  onBack: () => void;
  /**
   * What back says it goes to; "Back to spaces" by default. A stage that
   * goes back inside the space names that place instead (`Back to Chess`).
   */
  backLabel?: string | undefined;
  onMembers: () => void;
  onSettings?: (() => void) | undefined;
  onLeave?: (() => void) | undefined;
  onEnd?: (() => void) | undefined;
  onMinimize: () => void;
  /**
   * Under row 1: a refused change, the host gone offline. Rendered once;
   * nothing shows while it renders nothing.
   */
  notice?: JSX.Element | undefined;
  testIds?: SpaceShellTestIds | undefined;
};

/**
 * What a whole space screen (a template) needs beyond its game: row 1 and
 * what the space can do for a person.
 */
export type SpaceScreenChrome = SpaceShellChrome & {
  /**
   * A space action was chosen on a person (`SpacePersonActionId`:
   * `readyUp`, `removeFromSpace`, `inviteFriend`, …).
   */
  onPersonAction: (personId: string, action: string) => void;
  /** The optional person actions the product can carry out; none by default. */
  personCapabilities?: readonly SpacePersonCapability[] | undefined;
};

export type SpaceShellProps = SpaceShellChrome & {
  /** The viewer's role in the space. */
  role: SpaceRole;
  /** Row 2: what the space is doing now. */
  children: JSX.Element;
  /**
   * `heading` (default): the title is the screen's `h1`. `context`: the
   * screen in the stage brings its own heading (one not yet on a
   * template), so the title is plain text beside back and never the first
   * heading on the page.
   */
  nameAs?: 'heading' | 'context' | undefined;
  /**
   * `scroll` (default): the stage scrolls on its own when its content is
   * taller than the room left (choices, history, settings pages). `fixed`:
   * the content owns the room (a board over an action bar) and nothing
   * scrolls.
   */
  stage?: 'scroll' | 'fixed' | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * An open space: its `SpaceBar` (in place of the app bar) over a
 * scrollable page or a fixed game stage. The whole shell carries the
 * `live-space` transition name, so minimizing shrinks it into the pill.
 */
export function SpaceShell(props: SpaceShellProps): JSX.Element {
  const mode = useLayoutMode();
  return (
    <div
      class={styles['shell']}
      data-role={props.role}
      data-layout={mode()}
      {...dataAttrs({ component: 'SpaceShell', ...props.dataSet })}
    >
      <SpaceBar {...props} />
      {/* A notice comes and goes (a refused change, the host away): it
          floats over the screen, never a row that pushes the stage. */}
      <ToastStack dataSet={{ component: 'SpaceNotice' }}>
        {props.notice}
      </ToastStack>
      <main
        class={styles['stage']}
        data-space-row="stage"
        data-scroll={props.stage ?? 'scroll'}
      >
        {props.children}
      </main>
    </div>
  );
}
