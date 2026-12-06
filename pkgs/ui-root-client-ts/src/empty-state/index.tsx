import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { Button } from '../button/index';
import type { IconComponent } from '../create-icon/index';
import { H1 } from '../heading/index';
import type { StateBlockAlign, StateBlockVariant } from '../state-block/index';
import {
  StateBlock,
  StateBlockActions,
  StateBlockIcon,
} from '../state-block/index';

export type EmptyStateAction = {
  label: JSX.Element;
  onClick: () => void;
  dataSet?: ComponentDataSet | undefined;
};

export type EmptyStateProps = {
  /** Optional illustration or system icon above the title. */
  icon?: IconComponent | undefined;
  /** What is empty, in sentence case ("No friends yet"). */
  title: JSX.Element;
  pageHeading?: boolean | undefined;
  /** One line that says what to do next. Required: an empty state invites. */
  body: JSX.Element;
  /** The primary action that fills the screen, when the screen can do it. */
  action?: EmptyStateAction | undefined;
  /**
   * A quieter way out beside the primary action ("Go back"): an outlined
   * neutral button. Only shown with `action`.
   */
  secondaryAction?: EmptyStateAction | undefined;
  /** Layout density. Defaults to `'fill'`. */
  variant?: StateBlockVariant | undefined;
  /**
   * `start` lines the block up on its column's leading edge, under a page
   * title on the same edge. Defaults to `center`.
   */
  align?: StateBlockAlign | undefined;
  /** Live-region role when the empty block replaces a loading status. */
  role?: 'status' | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

function suffixedDataSet(
  dataSet: ComponentDataSet | undefined,
  suffix: string
): ComponentDataSet | undefined {
  const testid = dataSet?.['testid'];
  return typeof testid === 'string'
    ? { testid: `${testid}-${suffix}` }
    : undefined;
}

export function emptyStateActionDataSet(
  dataSet: ComponentDataSet | undefined
): ComponentDataSet | undefined {
  return suffixedDataSet(dataSet, 'action');
}

function EmptyStateActions(
  props: Pick<
    EmptyStateProps,
    'action' | 'secondaryAction' | 'align' | 'dataSet'
  > & {
    fill: boolean;
  }
): JSX.Element {
  return (
    <Show when={props.action}>
      {(action) => (
        <StateBlockActions align={props.align}>
          <Button
            title={action().label}
            intent="primary"
            size={props.fill ? 'md' : 'sm'}
            onClick={() => action().onClick()}
            dataSet={action().dataSet ?? emptyStateActionDataSet(props.dataSet)}
          />
          <Show when={props.secondaryAction}>
            {(secondary) => (
              <Button
                title={secondary().label}
                intent="neutral"
                variant="outline"
                size={props.fill ? 'md' : 'sm'}
                onClick={() => secondary().onClick()}
                dataSet={suffixedDataSet(props.dataSet, 'secondary')}
              />
            )}
          </Show>
        </StateBlockActions>
      )}
    </Show>
  );
}

/** Explains why a collection is empty and what the user can do next. */
export function EmptyState(props: EmptyStateProps): JSX.Element {
  const variant = (): StateBlockVariant => props.variant ?? 'fill';
  const isFill = (): boolean => variant() === 'fill';
  const centered = (): boolean => (props.align ?? 'center') === 'center';
  return (
    <StateBlock
      variant={variant()}
      align={props.align}
      role={props.role}
      dataSet={{ component: 'EmptyState', ...props.dataSet }}
    >
      <Show when={props.icon}>
        {(icon) => <StateBlockIcon icon={icon()} variant={variant()} />}
      </Show>
      <Show
        when={props.pageHeading}
        fallback={
          <p
            class={[
              'text w-full',
              {
                textSubtitle: isFill(),
                textLabel: !isFill(),
                'text-center': centered(),
              },
            ]}
          >
            {props.title}
          </p>
        }
      >
        <H1
          size={isFill() ? 'subtitle' : 'label'}
          align={props.align ?? 'center'}
        >
          {props.title}
        </H1>
      </Show>
      <p
        class={[
          'text text-text-secondary w-full',
          {
            textBody: isFill(),
            textCaption: !isFill(),
            'text-center': centered(),
          },
        ]}
      >
        {props.body}
      </p>
      <EmptyStateActions
        action={props.action}
        secondaryAction={props.secondaryAction}
        align={props.align}
        dataSet={props.dataSet}
        fill={isFill()}
      />
    </StateBlock>
  );
}
