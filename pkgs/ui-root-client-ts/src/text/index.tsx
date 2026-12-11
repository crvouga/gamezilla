import { ariaBoolean } from '@pkgs/ui-root-shared-ts/aria-boolean';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { componentId, dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { spaced } from '../layout-classes';
import type { TextStyleProps } from '../text-classes';
import { textStyleClass } from '../text-classes';

export type TextVariant =
  | 'body'
  | 'bodyBold'
  | 'caption'
  | 'label'
  | 'title'
  | 'subtitle'
  | 'heading'
  | 'navigationTitle'
  | 'link'
  | 'mono';

export type TextElement =
  | 'span'
  | 'p'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'label'
  | 'strong'
  | 'em'
  | 'code'
  | 'time';

export type TextRole =
  | 'body'
  | 'rowTitle'
  | 'bodyBold'
  | 'label'
  | 'caption'
  | 'footnote'
  | 'sectionLabel'
  | 'stat'
  | 'mono';

export type TextAriaRole = 'status' | 'alert' | 'note' | 'presentation';

export type TextProps = TextStyleProps & {
  /** Text content. Never a layout component. */
  children?: JSX.Element | undefined;
  /** The type role; `inherit` keeps the surrounding text's type. */
  variant?: TextRole | 'inherit' | undefined;
  id?: string | undefined;
  /** Rendered as `data-testid`. */
  testId?: string | undefined;
  /**
   * Machine-readable marks for tests and harnesses, written as
   * `data-<key>` (a state, an instant, an amount in cents).
   */
  dataSet?: ComponentDataSet | undefined;
  role?: TextAriaRole | undefined;
  'aria-label'?: string | undefined;
  'aria-describedby'?: string | undefined;
  'aria-live'?: 'off' | 'polite' | 'assertive' | undefined;
  'aria-atomic'?: boolean | undefined;
  'aria-hidden'?: boolean | undefined;
};

export type TimeProps = TextProps & {
  /** Machine-readable instant or duration (the `datetime` attribute). */
  dateTime: string;
};

const ROLE: Readonly<Record<TextRole | 'inherit', string>> = {
  body: 'text textBody',
  rowTitle: 'text textBody textRowTitle',
  bodyBold: 'text textBodyBold',
  label: 'text textLabel',
  caption: 'text textCaption',
  footnote: 'text textFootnote',
  sectionLabel: 'text textSectionLabel',
  stat: 'text textStat',
  mono: 'text textMono',
  inherit: '',
};

type TextHostKind = {
  readonly role: TextRole | 'inherit';
  readonly inline: boolean;
  readonly emphasis?: string;
};

const KIND = {
  P: { role: 'body', inline: false },
  Text: { role: 'body', inline: true },
  Strong: { role: 'inherit', inline: true, emphasis: 'font-semibold' },
  Em: { role: 'inherit', inline: true, emphasis: 'italic' },
  Code: { role: 'mono', inline: true },
  Time: { role: 'inherit', inline: true },
} as const satisfies Record<string, TextHostKind>;

function textClass(kind: TextHostKind, text: TextProps): string {
  const role = text.variant ?? kind.role;
  return spaced([
    ROLE[role],
    kind.inline && role !== 'inherit' && text.lines === undefined
      ? 'inline'
      : undefined,
    kind.emphasis,
    textStyleClass(text),
  ]);
}

/** A paragraph: a block of text in one role. */
export function P(props: TextProps): JSX.Element {
  return (
    <p
      class={textClass(KIND.P, props)}
      id={props.id}
      data-testid={props.testId}
      data-component={componentId('P')}
      {...dataAttrs(props.dataSet)}
      role={props.role}
      aria-label={props['aria-label']}
      aria-describedby={props['aria-describedby']}
      aria-live={props['aria-live']}
      aria-atomic={ariaBoolean(props['aria-atomic'])}
      aria-hidden={ariaBoolean(props['aria-hidden'])}
    >
      {props.children}
    </p>
  );
}

/** A run of text inside a line, or a short standalone label. */
export function Text(props: TextProps): JSX.Element {
  return (
    <span
      class={textClass(KIND.Text, props)}
      id={props.id}
      data-testid={props.testId}
      data-component={componentId('Text')}
      {...dataAttrs(props.dataSet)}
      role={props.role}
      aria-label={props['aria-label']}
      aria-describedby={props['aria-describedby']}
      aria-live={props['aria-live']}
      aria-atomic={ariaBoolean(props['aria-atomic'])}
      aria-hidden={ariaBoolean(props['aria-hidden'])}
    >
      {props.children}
    </span>
  );
}

/** Strong importance. Bolder than the text around it. */
export function Strong(props: TextProps): JSX.Element {
  return (
    <strong
      class={textClass(KIND.Strong, props)}
      id={props.id}
      data-testid={props.testId}
      data-component={componentId('Strong')}
      {...dataAttrs(props.dataSet)}
      role={props.role}
      aria-label={props['aria-label']}
      aria-describedby={props['aria-describedby']}
      aria-live={props['aria-live']}
      aria-atomic={ariaBoolean(props['aria-atomic'])}
      aria-hidden={ariaBoolean(props['aria-hidden'])}
    >
      {props.children}
    </strong>
  );
}

/** Stress emphasis. Italic in the text around it. */
export function Em(props: TextProps): JSX.Element {
  return (
    <em
      class={textClass(KIND.Em, props)}
      id={props.id}
      data-testid={props.testId}
      data-component={componentId('Em')}
      {...dataAttrs(props.dataSet)}
      role={props.role}
      aria-label={props['aria-label']}
      aria-describedby={props['aria-describedby']}
      aria-live={props['aria-live']}
      aria-atomic={ariaBoolean(props['aria-atomic'])}
      aria-hidden={ariaBoolean(props['aria-hidden'])}
    >
      {props.children}
    </em>
  );
}

/** An inline identifier, key or command. A block of code is `CodeBlock`. */
export function Code(props: TextProps): JSX.Element {
  return (
    <code
      class={textClass(KIND.Code, props)}
      id={props.id}
      data-testid={props.testId}
      data-component={componentId('Code')}
      {...dataAttrs(props.dataSet)}
      role={props.role}
      aria-label={props['aria-label']}
      aria-describedby={props['aria-describedby']}
      aria-live={props['aria-live']}
      aria-atomic={ariaBoolean(props['aria-atomic'])}
      aria-hidden={ariaBoolean(props['aria-hidden'])}
    >
      {props.children}
    </code>
  );
}

/** A date, time or duration, with its machine-readable form. */
export function Time(props: TimeProps): JSX.Element {
  return (
    <time
      class={textClass(KIND.Time, props)}
      id={props.id}
      datetime={props.dateTime}
      data-testid={props.testId}
      data-component={componentId('Time')}
      {...dataAttrs(props.dataSet)}
      role={props.role}
      aria-label={props['aria-label']}
      aria-describedby={props['aria-describedby']}
      aria-live={props['aria-live']}
      aria-atomic={ariaBoolean(props['aria-atomic'])}
      aria-hidden={ariaBoolean(props['aria-hidden'])}
    >
      {props.children}
    </time>
  );
}

export type SwapTextProps = {
  children: JSX.Element;
};

/**
 * `SwapText` -- words that are replaced where they stand. Centred or
 * end-aligned words start somewhere else whenever their length changes, so
 * editing them in place moves them; a fresh run of text simply takes the
 * place of the last one. Put it inside the block that holds the words (and
 * any live region), never around it.
 *
 * @example
 * ```tsx
 * <P align="center" role="status"><SwapText>{message()}</SwapText></P>
 * ```
 */
export function SwapText(props: SwapTextProps): JSX.Element {
  const words = createMemo(() => ({ text: props.children }));
  return (
    <Show when={words()} keyed>
      {(shown) => <span>{shown.text}</span>}
    </Show>
  );
}
