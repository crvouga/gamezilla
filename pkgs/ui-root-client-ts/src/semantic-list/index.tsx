import { componentId } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';

export type SemanticListProps = {
  /** `ListEntry` children only. */
  children?: JSX.Element | undefined;
  'aria-label'?: string | undefined;
  'aria-labelledby'?: string | undefined;
  id?: string | undefined;
  /** Rendered as `data-testid`. */
  testId?: string | undefined;
};

export type ListEntryProps = {
  children?: JSX.Element | undefined;
  id?: string | undefined;
  /** Rendered as `data-testid`. */
  testId?: string | undefined;
};

/** Items whose order carries no meaning. */
export function UnorderedList(props: SemanticListProps): JSX.Element {
  return (
    <ul
      class="contents"
      id={props.id}
      data-testid={props.testId}
      data-component={componentId('UnorderedList')}
      aria-label={props['aria-label']}
      aria-labelledby={props['aria-labelledby']}
    >
      {props.children}
    </ul>
  );
}

/** Items in a meaningful order: steps, a ranking, moves. */
export function OrderedList(
  props: SemanticListProps & {
    /** The first item's number, when the list shows the later part of a longer one. */
    start?: number | undefined;
  }
): JSX.Element {
  return (
    <ol
      class="contents"
      start={props.start}
      id={props.id}
      data-testid={props.testId}
      data-component={componentId('OrderedList')}
      aria-label={props['aria-label']}
      aria-labelledby={props['aria-labelledby']}
    >
      {props.children}
    </ol>
  );
}

/** One item of an `UnorderedList` or `OrderedList`. */
export function ListEntry(props: ListEntryProps): JSX.Element {
  return (
    <li
      class="contents"
      id={props.id}
      data-testid={props.testId}
      data-component={componentId('ListEntry')}
    >
      {props.children}
    </li>
  );
}
