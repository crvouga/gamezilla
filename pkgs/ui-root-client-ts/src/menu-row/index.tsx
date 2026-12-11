import type { LocalizedString } from '@pkgs/i18n-shared-ts/localized-string';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createMemo, Match, Show, Switch } from 'solid-js';
import type { IconComponent } from '../create-icon/index';
import { iconPixels } from '../create-icon/index';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
} from '../icons';
import { LinkHost } from '../link-host';
import type { TextLines } from '../text-classes';
import { textStyleClass } from '../text-classes';
import type { UiCue } from '../theme-context/index';
import { useUiCue } from '../theme-context/index';
import styles from './menu-row.module.css';

export type MenuRowIconTone =
  | 'neutral'
  | 'brand'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger';

export type MenuRowSubmit = {
  readonly name: string;
  readonly value: string;
};

export type MenuRowProps = {
  title: JSX.Element;
  /**
   * Lines the `title` may wrap to before it ends in an ellipsis. Default
   * `1`; a row that is a sentence (a plan's benefit) takes more.
   */
  titleLines?: TextLines | undefined;
  caption?: JSX.Element | undefined;
  /** Rendered before the title (e.g. an icon or avatar). */
  leading?: JSX.Element | undefined;
  /**
   * The tint of the tile a `leading` icon stands on, so a long menu is told
   * apart at a glance. Art and avatars are drawn as they are. Default
   * `neutral`; a destructive row's is `danger`.
   */
  iconTone?: MenuRowIconTone | undefined;
  /**
   * Secondary value shown right-aligned before the chevron (e.g. `Dark`,
   * `1.2.0`). Use for key/value detail rows and current-choice rows.
   */
  value?: JSX.Element | undefined;
  /**
   * Lines the `value` may wrap to before it ends in an ellipsis. Default
   * `1`; a detail row whose value is a timestamp or a version takes more.
   */
  valueLines?: TextLines | undefined;
  /**
   * The `value` arrives after the row does (it loads, or syncs in). Its
   * column and a control's height are held from the start, so the title and
   * caption wrap once and the row never changes size.
   */
  valueArrives?: boolean | undefined;
  /** Replace the default trailing chevron with custom content. */
  trailing?: JSX.Element | undefined;
  /**
   * A control of its own at the row's far end, beside the row's press
   * target and never inside it (a "…" menu on a row that opens something).
   * The row stays one native button or link, the accessory another.
   */
  accessory?: JSX.Element | undefined;
  /** Hide the trailing disclosure chevron. Defaults to `false`. */
  hideChevron?: boolean | undefined;
  /**
   * Make the row a disclosure (WAI-ARIA): it shows or hides the rows after
   * it instead of going somewhere. The row announces `aria-expanded`, and
   * its chevron points down while closed and up while open. Pair with
   * `onClick` to toggle.
   */
  expanded?: boolean | undefined;
  /** Render the row in its "current selection" state. */
  selected?: boolean | undefined;
  /**
   * `destructive` paints the title in the destructive ink: an action that
   * ends or removes something (sign out everywhere, delete). The row stays
   * calm otherwise; its confirmation carries the weight. Default `default`.
   */
  tone?: 'default' | 'destructive' | undefined;
  /**
   * Announce a static row as the current item of its set
   * (`aria-current="true"`), e.g. the plan a person is on. Interactive rows
   * announce `selected` instead.
   */
  current?: boolean | undefined;
  onClick?: (() => void) | undefined;
  /** Render as a link to this URL. */
  href?: string | undefined;
  /**
   * Render as a submit button for the enclosing form, posting
   * `name=value` — how a list of choices submits the one picked.
   */
  submit?: MenuRowSubmit | undefined;
  disabled?: boolean | undefined;
  'aria-label'?: LocalizedString | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

function MenuRowChevron(props: {
  expanded: boolean | undefined;
  selected: boolean;
}): JSX.Element {
  const color = (): string => (props.selected ? 'tint' : 'icon');
  return (
    <Switch>
      <Match when={props.expanded === undefined}>
        <ChevronRightIcon size="md" color={color()} />
      </Match>
      <Match when={props.expanded === true}>
        <ChevronUpIcon size="md" color={color()} />
      </Match>
      <Match when={props.expanded === false}>
        <ChevronDownIcon size="md" color={color()} />
      </Match>
    </Switch>
  );
}

function MenuRowValue(props: {
  value: JSX.Element;
  lines: TextLines;
  arrives: boolean;
}): JSX.Element {
  const value = createMemo(() => ({ words: props.value }));
  return (
    <Show when={value()} keyed>
      {(shown) => (
        <div
          class={[
            `text text-text-secondary text-right -me-1 ${textStyleClass({ lines: props.lines })}`,
            props.arrives
              ? `${styles['arrives']} shrink-0 w-2/5`
              : 'shrink max-w-9/20',
          ]}
        >
          {shown.words}
        </div>
      )}
    </Show>
  );
}

function MenuRowTrailing(props: {
  value: JSX.Element | undefined;
  valueLines: TextLines | undefined;
  valueArrives: boolean;
  trailing: JSX.Element | undefined;
  hideChevron: boolean;
  expanded: boolean | undefined;
  selected: boolean;
  picked: boolean;
}): JSX.Element {
  const end = (): JSX.Element => (
    <Show
      when={props.trailing !== undefined}
      fallback={
        <Switch>
          <Match when={!props.hideChevron}>
            <MenuRowChevron
              expanded={props.expanded}
              selected={props.selected}
            />
          </Match>
          <Match when={props.picked}>
            <CheckIcon size="md" color="tint" bold />
          </Match>
        </Switch>
      }
    >
      {props.trailing}
    </Show>
  );
  return (
    <Show
      when={props.value !== undefined && props.value !== null}
      fallback={end()}
    >
      <MenuRowValue
        value={props.value}
        lines={props.valueLines ?? 1}
        arrives={props.valueArrives}
      />
      {end()}
    </Show>
  );
}

function MenuRowBody(
  props: MenuRowProps & { interactive: boolean }
): JSX.Element {
  const selected = () => props.selected === true;
  const destructive = () => props.tone === 'destructive';
  return (
    <div class="box flex-row items-stretch pl-4 min-h-13">
      <Show when={props.leading !== undefined}>
        <div
          data-slot="row-leading"
          data-icon-tone={
            props.iconTone ?? (destructive() ? 'danger' : 'neutral')
          }
          class={`box items-center justify-center min-w-6 shrink-0 py-3 pr-3 ${styles['leading']}`}
        >
          {props.leading}
        </div>
      </Show>
      <div class="panelRule box flex-1 min-w-0 flex-row items-center gap-3 py-3 pr-4">
        <div class="box flex-1 min-w-0 items-start">
          <div
            class={[
              `text textBody textRowTitle max-w-full ${textStyleClass({ lines: props.titleLines ?? 1 })}`,
              {
                'text-tint': selected(),
                'text-destructive': !selected() && destructive(),
                'text-text': !selected() && !destructive(),
              },
            ]}
          >
            {props.title}
          </div>
          <Show when={props.caption}>
            <div class="text textCaption max-w-full">{props.caption}</div>
          </Show>
        </div>
        <MenuRowTrailing
          value={props.value}
          valueLines={props.valueLines}
          valueArrives={props.valueArrives === true}
          trailing={props.trailing}
          hideChevron={props.hideChevron === true || !props.interactive}
          expanded={props.expanded}
          selected={selected()}
          picked={selected() && props.interactive}
        />
      </div>
    </div>
  );
}

function rowClass(selected: boolean): string {
  return selected ? 'bg-tint-subtle' : '';
}

type MenuRowHost = 'static' | 'action' | 'link' | 'submit';

function menuRowHost(
  row: Pick<MenuRowProps, 'href' | 'submit' | 'onClick'>
): MenuRowHost {
  if (row.href !== undefined) return 'link';
  if (row.submit !== undefined) return 'submit';
  return row.onClick === undefined ? 'static' : 'action';
}

function menuRowCue(row: Pick<MenuRowProps, 'tone' | 'expanded'>): UiCue {
  if (row.expanded !== undefined) return row.expanded ? 'collapse' : 'expand';
  return row.tone === 'destructive' ? 'press-destructive' : 'press';
}

function MenuRowLink(
  props: MenuRowProps & MenuRowPart & { href: string }
): JSX.Element {
  const cue = useUiCue();
  return (
    <LinkHost
      class={[
        `clickable ${rowClass(props.selected === true)}`,
        props.disabled === true
          ? 'opacity-disabled cursor-not-allowed'
          : 'clickableTint',
      ]}
      {...partAttrs(props.part, props.dataSet)}
      href={props.disabled ? undefined : props.href}
      disabled={props.disabled === true}
      aria-disabled={props.disabled ? 'true' : undefined}
      onClick={(event) => {
        if (props.disabled) {
          event.preventDefault();
          return;
        }
        cue('forward');
        if (props.onClick === undefined) return;
        event.preventDefault();
        props.onClick();
      }}
      aria-label={props['aria-label']}
      aria-current={props.selected === true ? 'page' : undefined}
    >
      <MenuRowBody {...props} interactive />
    </LinkHost>
  );
}

type MenuRowPart = { readonly part?: 'action' | undefined };

function partAttrs(
  part: MenuRowPart['part'],
  dataSet: MenuRowProps['dataSet']
) {
  return part === 'action'
    ? dataAttrs({ component: 'MenuRowAction' })
    : dataAttrs({ component: 'MenuRow', ...dataSet });
}

function MenuRowButton(props: MenuRowProps & MenuRowPart): JSX.Element {
  const cue = useUiCue();
  return (
    <SdkButton
      class={[
        `clickable clickableTint ${rowClass(props.selected === true)}`,
        { 'opacity-disabled': props.disabled === true },
      ]}
      {...partAttrs(props.part, props.dataSet)}
      type={props.submit === undefined ? 'button' : 'submit'}
      name={props.submit?.name}
      value={props.submit?.value}
      onClick={() => {
        cue(menuRowCue(props));
        props.onClick?.();
      }}
      disabled={props.disabled === true}
      aria-label={props['aria-label']}
      aria-current={props.selected === true ? 'true' : undefined}
      aria-expanded={
        props.expanded === undefined ? undefined : `${props.expanded}`
      }
    >
      <MenuRowBody {...props} interactive />
    </SdkButton>
  );
}

function MenuRowPressable(
  props: MenuRowProps & MenuRowPart & { host: MenuRowHost }
): JSX.Element {
  return (
    <Show
      when={props.host === 'link' ? props.href : undefined}
      fallback={<MenuRowButton {...props} />}
    >
      {(href) => <MenuRowLink {...props} href={href()} />}
    </Show>
  );
}

function MenuRowSplit(
  props: MenuRowProps & { host: MenuRowHost }
): JSX.Element {
  return (
    <div
      class={`${styles['split']} box flex-row items-stretch ${rowClass(props.selected === true)}`}
      {...dataAttrs({ component: 'MenuRow', ...props.dataSet })}
    >
      <div class={`${styles['action']} box flex-1 min-w-0`}>
        <MenuRowPressable {...props} part="action" />
      </div>
      <div class="panelRule box flex-row items-center shrink-0 pr-2">
        {props.accessory}
      </div>
    </div>
  );
}

/**
 * `MenuRow` -- a tappable navigation row with title, optional caption, and a
 * trailing disclosure chevron.
 *
 * One anatomy for every row in the product: at least 52px tall with 16px
 * insets, a leading slot (an icon on a 36px tinted tile, or an avatar), a
 * one-line `textBody` title that ends in an ellipsis, an optional caption,
 * an optional right-aligned secondary value, and a 20px trailing chevron.
 * Rows live inside a panel (`MenuList`), which owns the surface and the
 * radius; a row never paints its own. The hairline above a row starts at its
 * text column, past the leading slot.
 * Hover and press fade a tint in over 150ms, keyboard focus draws the ring
 * inside the panel, and a disabled row fades to the disabled opacity.
 *
 * Interactive rows use native buttons and links. Static detail rows and rows
 * whose trailing control owns the interaction use plain boxes. `MenuList`
 * groups these mixed controls without imposing command-menu keyboard semantics.
 * An `accessory` (a "…" menu) sits at the row's end beside its press
 * target, never inside it, on the same hairline.
 * Pass `selected` to opt into a `tintSubtle` row fill; with `hideChevron`
 * (a list of choices) the picked row ends in a check; `tone="destructive"`
 * paints the title in the destructive ink. `submit` carries
 * `name=value` into the surrounding form. `expanded` makes the row a
 * disclosure for the rows after it (a down / up chevron, `aria-expanded`).
 *
 * @example
 * ```tsx
 * <MenuRow
 *   title="Sound"
 *   onClick={() => router.push('/more/sound')}
 * />
 * ```
 */
export function MenuRow(props: MenuRowProps): JSX.Element {
  const host = (): MenuRowHost =>
    menuRowHost({
      href: props.href,
      submit: props.submit,
      onClick: props.onClick,
    });
  const split = () => props.accessory !== undefined && host() !== 'static';
  return (
    <Switch>
      <Match when={split()}>
        <MenuRowSplit {...props} host={host()} />
      </Match>
      <Match when={host() !== 'static'}>
        <MenuRowPressable {...props} host={host()} />
      </Match>
      <Match when={host() === 'static'}>
        <div
          class={`box ${rowClass(props.selected === true)}`}
          {...dataAttrs({ component: 'MenuRow', ...props.dataSet })}
          aria-label={props['aria-label']}
          aria-current={props.current === true ? 'true' : undefined}
        >
          <MenuRowBody
            {...props}
            trailing={
              props.accessory === undefined ? (
                props.trailing
              ) : (
                <div class="box flex-row items-center gap-2">
                  {props.trailing}
                  {props.accessory}
                </div>
              )
            }
            interactive={false}
          />
        </div>
      </Match>
    </Switch>
  );
}

export type MenuRowActionMarkProps = {
  /** The glyph of what pressing the row does (invite, challenge, add). */
  icon: IconComponent;
  /**
   * `primary` is the action fill, for the one row a list leads with;
   * `neutral` (default) is raised paper.
   */
  tone?: 'neutral' | 'primary' | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `MenuRowActionMark` -- the mark of what pressing a row does, as the row's
 * `trailing` in place of its chevron: a 44px raised tile carrying one
 * glyph, for a row whose press acts at once (invite this person) rather
 * than opening a screen. Decorative: the row is the control and its words
 * say what a press does, so the mark is hidden from assistive technology.
 *
 * @example
 * ```tsx
 * <MenuRow
 *   title="jordan_plays"
 *   caption="Invite to play"
 *   trailing={<MenuRowActionMark icon={UserPlusIcon} />}
 *   onClick={invite}
 * />
 * ```
 */
export function MenuRowActionMark(props: MenuRowActionMarkProps): JSX.Element {
  const Glyph = dynamic(() => props.icon);
  return (
    <span
      class={styles['actionMark']}
      data-tone={props.tone ?? 'neutral'}
      aria-hidden="true"
      {...dataAttrs({ component: 'MenuRowActionMark', ...props.dataSet })}
    >
      <Glyph size={iconPixels(20)} />
    </span>
  );
}
