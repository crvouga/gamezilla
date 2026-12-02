import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { Show } from 'solid-js';
import type { IconComponent } from '../create-icon/index';
import { iconPixels } from '../create-icon/index';
import { FloatingMenu } from '../floating-menu/index';
import type { FloatingMenuPlacement } from '../floating-menu-position';
import { IconButton, type IconButtonSize } from '../icon-button/index';
import { EllipsisIcon, MenuIcon } from '../icons';
import type { UiCue } from '../theme-context/index';
import type { TooltipPlacement } from '../tooltip/index';
import type { AnchoredMenuController } from '../use-anchored-menu';
import { useAnchoredMenu } from '../use-anchored-menu';
import styles from './overflow-menu-button.module.css';

export const OVERFLOW_MENU_DEFAULT_WIDTH = 280;

export const OVERFLOW_MENU_WIDTHS = {
  sm: 200,
  md: 220,
  lg: 280,
} as const;

export type OverflowMenuWidth = keyof typeof OVERFLOW_MENU_WIDTHS;

export type OverflowMenuAction = {
  id: string;
  label: JSX.Element;
  subtitle?: JSX.Element | undefined;
  icon?: IconComponent | undefined;
  leading?: JSX.Element | undefined;
  onClick: () => void;
  trailing?: JSX.Element | undefined;
  disabled?: boolean | undefined;
  endsGroup?: boolean | undefined;
  tone?: 'default' | 'destructive' | undefined;
  /** The moment choosing this action names, in place of the menu's own pick. */
  cue?: UiCue | undefined;
  'aria-label'?: string | undefined;
  dataSet?: ComponentDataSet | undefined;
};

export type OverflowMenuHeader = {
  title: JSX.Element;
  subtitle?: JSX.Element | undefined;
  avatar?: JSX.Element | undefined;
  badge?: JSX.Element | undefined;
};

export type OverflowMenuContentRow =
  | {
      type: 'item';
      id: string;
      label: JSX.Element;
      icon: IconComponent;
      onClick: () => void;
      subtitle?: JSX.Element | undefined;
      leading?: JSX.Element | undefined;
      trailing?: JSX.Element | undefined;
      disabled?: boolean | undefined;
      tone?: 'default' | 'destructive' | undefined;
      cue?: UiCue | undefined;
      'aria-label'?: string | undefined;
      dataSet?: ComponentDataSet | undefined;
    }
  | { type: 'divider'; id: string };

export type OverflowMenuContent = {
  header?: OverflowMenuHeader | undefined;
  rows: readonly OverflowMenuContentRow[];
};

export type OverflowMenuRenderProps = {
  open: boolean;
  onClose: () => void;
  anchor: HTMLElement | null;
  width: number;
  content: OverflowMenuContent;
  placement: FloatingMenuPlacement;
};

export type OverflowMenuButtonProps = {
  /** Actions rendered inside the dropdown. */
  actions: readonly OverflowMenuAction[];
  /**
   * Panel header (title + optional subtitle). Omit for a small menu of a
   * row or two whose trigger already says what it is for.
   */
  header?: OverflowMenuHeader | undefined;
  /** Trigger diameter in px. Defaults to 40. Ignored when `trigger` is set. */
  size?: IconButtonSize | undefined;
  /** Trigger icon. Defaults to the hamburger `MenuIcon`. Ignored when `trigger`. */
  icon?: IconComponent | undefined;
  /**
   * Custom trigger face. When set, wraps the node in a `Clickable` that opens
   * the menu (default IconButton is skipped).
   */
  trigger?: JSX.Element | undefined;
  /**
   * A short visible word beside the icon (`Move`), drawn as an outlined
   * pill. Ignored with a custom face.
   */
  label?: string | undefined;
  /** Trigger accessible name. */
  'aria-label': string;
  /** Width of the dropdown panel: a named step. Defaults to `lg`. */
  width?: OverflowMenuWidth | undefined;
  /** Static menu placement. Defaults to `bottom-end`. */
  placement?: FloatingMenuPlacement | undefined;
  /**
   * Static tooltip placement on the default IconButton trigger. Defaults to
   * the menu `placement` so edge chrome (e.g. trailing account) does not clip.
   */
  tooltipPlacement?: TooltipPlacement | undefined;
  /** Overrides the default {@link FloatingMenu} dropdown. */
  renderMenu?: ((menu: OverflowMenuRenderProps) => JSX.Element) | undefined;
  /** Notified when the trigger is clicked (after the menu opens). */
  onClick?: (() => void) | undefined;
  /** DOM `data-*` identifiers, applied to the clickable trigger (`data-testid`, …). */
  dataSet?: ComponentDataSet | undefined;
};

const DEFAULT_ACTION_ICON = EllipsisIcon;

function triggerIconSize(size: IconButtonSize): number {
  if (size === 'md' || size === 'lg') return 24;
  return size === 'sm' ? 20 : 16;
}

export function buildOverflowMenuContent(
  actions: readonly OverflowMenuAction[],
  onClose: () => void,
  header?: OverflowMenuHeader
): OverflowMenuContent {
  const rows: OverflowMenuContentRow[] = [];
  actions.forEach((a, idx) => {
    rows.push({
      type: 'item',
      id: a.id,
      label: a.label,
      icon: a.icon ?? DEFAULT_ACTION_ICON,
      onClick: () => {
        onClose();
        a.onClick();
      },
      subtitle: a.subtitle,
      leading: a.leading,
      trailing: a.trailing,
      disabled: a.disabled,
      tone: a.tone,
      cue: a.cue,
      'aria-label': a['aria-label'],
      dataSet: a.dataSet,
    });
    if (a.endsGroup === true && idx < actions.length - 1) {
      rows.push({ type: 'divider', id: `${a.id}-end-group` });
    }
  });
  return header === undefined ? { rows } : { header, rows };
}

export function renderDefaultOverflowMenu(
  menu: OverflowMenuRenderProps
): JSX.Element {
  return (
    <FloatingMenu
      open={menu.open}
      onClose={menu.onClose}
      anchor={menu.anchor}
      width={menu.width}
      placement={menu.placement}
      content={menu.content}
    />
  );
}

function LabelledFace(props: {
  icon: IconComponent;
  label: string;
}): JSX.Element {
  const FaceIcon = dynamic(() => props.icon);
  return (
    <span class={styles['labelled']}>
      <FaceIcon size="sm" />
      <span class="text textLabel">{props.label}</span>
    </span>
  );
}

function TriggerFace(props: {
  menu: AnchoredMenuController;
  size: IconButtonSize;
  icon: IconComponent;
  trigger: JSX.Element | undefined;
  'aria-label': string;
  tooltipPlacement: TooltipPlacement;
  onOpen: () => void;
  dataSet: ComponentDataSet | undefined;
}): JSX.Element {
  const TriggerIcon = dynamic(() => props.icon);
  return (
    <Show
      when={props.trigger !== undefined}
      fallback={
        <IconButton
          size={props.size}
          onClick={props.onOpen}
          cue="none"
          label={props['aria-label']}
          aria-label={props['aria-label']}
          aria-haspopup="menu"
          aria-expanded={props.menu.open()}
          tooltipPlacement={props.tooltipPlacement}
          dataSet={props.dataSet}
        >
          <TriggerIcon size={iconPixels(triggerIconSize(props.size))} />
        </IconButton>
      }
    >
      <SdkButton
        class="clickable clickableTint rounded-full overflow-hidden"
        {...dataAttrs(props.dataSet)}
        type="button"
        onClick={() => props.onOpen()}
        aria-label={props['aria-label']}
        aria-haspopup="menu"
        aria-expanded={props.menu.open() ? 'true' : 'false'}
      >
        {props.trigger}
      </SdkButton>
    </Show>
  );
}

/**
 * `OverflowMenuButton` -- icon (or custom) trigger for a "more actions" menu.
 *
 * Owns the trigger face + open/close state ({@link useAnchoredMenu}) and
 * turns `actions` into a {@link OverflowMenuContent} (rows + optional
 * dividers). By default the dropdown is a {@link FloatingMenu} anchored to
 * the trigger; pass `renderMenu` to supply any other anchored panel. The
 * trigger renders nothing when `actions` is empty so consumers can keep the
 * component mounted conditionally.
 *
 * @example
 * ```tsx
 * <OverflowMenuButton
 *   aria-label={t`More`}
 *   header={{ title: t`More` }}
 *   actions={[
 *     { id: 'devtools', label: 'Developer tools', icon: CodeIcon, onClick: openDebug, endsGroup: true },
 *     { id: 'leave', label: 'Leave space', icon: LogOutIcon, onClick: leave },
 *   ]}
 * />
 * ```
 */
export function OverflowMenuButton(
  props: OverflowMenuButtonProps
): JSX.Element {
  const menu = useAnchoredMenu();
  const content = (): OverflowMenuContent =>
    buildOverflowMenuContent(props.actions, menu.close, props.header);
  const onOpen = (): void => {
    menu.openMenu();
    props.onClick?.();
  };
  const renderMenu = () => props.renderMenu ?? renderDefaultOverflowMenu;
  return (
    <Show when={props.actions.length > 0}>
      <div
        class={['box', { 'shrink max-w-full': props.trigger !== undefined }]}
        data-component="OverflowMenuButton"
        ref={menu.setTrigger}
      >
        <TriggerFace
          menu={menu}
          size={props.size ?? 'md'}
          icon={props.icon ?? MenuIcon}
          trigger={
            props.trigger ??
            (props.label === undefined ? undefined : (
              <LabelledFace icon={props.icon ?? MenuIcon} label={props.label} />
            ))
          }
          aria-label={props['aria-label']}
          tooltipPlacement={
            props.tooltipPlacement ?? props.placement ?? 'bottom-end'
          }
          onOpen={onOpen}
          dataSet={props.dataSet}
        />
      </div>
      {renderMenu()({
        get open() {
          return menu.open();
        },
        onClose: menu.close,
        get anchor() {
          return menu.anchor();
        },
        get width() {
          return OVERFLOW_MENU_WIDTHS[props.width ?? 'lg'];
        },
        get content() {
          return content();
        },
        get placement() {
          return props.placement ?? 'bottom-end';
        },
      })}
    </Show>
  );
}
