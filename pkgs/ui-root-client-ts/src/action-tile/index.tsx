/** @jsxImportSource @solidjs/web */

import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import type { IconComponent } from '../create-icon/index';
import styles from './action-tile.module.css';

export type ActionTileTone = 'neutral' | 'primary';

export type ActionTileProps = {
  /** The glyph of what pressing the row does (invite, challenge, add). */
  icon: IconComponent;
  /**
   * `primary` is the action fill, for the one row a list leads with;
   * `neutral` (default) is raised paper.
   */
  tone?: ActionTileTone | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `ActionTile` -- the mark of what pressing a row does, at the row's far
 * end in place of its chevron: a 44px raised tile carrying one glyph, for a
 * row whose press acts at once (invite this person) rather than opening a
 * screen. Decorative: the row is the control and its words say what a press
 * does, so the tile is hidden from assistive technology.
 *
 * @example
 * ```tsx
 * <MenuRow
 *   title="jordan_plays"
 *   caption="Invite to play"
 *   trailing={<ActionTile icon={UserPlusIcon} />}
 *   onClick={invite}
 * />
 * ```
 */
export function ActionTile(props: ActionTileProps): JSX.Element {
  const Glyph = dynamic(() => props.icon);
  return (
    <span
      class={styles['tile']}
      data-tone={props.tone ?? 'neutral'}
      aria-hidden="true"
      {...dataAttrs({ component: 'ActionTile', ...props.dataSet })}
    >
      <Glyph size={20} />
    </span>
  );
}
