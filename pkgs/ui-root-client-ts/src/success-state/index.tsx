import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { Button } from '../button/index';
import type { IconComponent } from '../create-icon/index';
import { CircleCheckIcon } from '../icons';
import {
  StateBlock,
  StateBlockActions,
  StateBlockIcon,
} from '../state-block/index';

export type SuccessStateAction = {
  label: JSX.Element;
  onClick: () => void;
};

export type SuccessStateProps = {
  /** Defaults to the design-system check-in-circle icon. */
  icon?: IconComponent | undefined;
  title: JSX.Element;
  body?: JSX.Element | undefined;
  /** Optional CTA below the body. */
  action?: SuccessStateAction | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `SuccessState` -- the success outcome of a dialog flow.
 *
 * The success counterpart to `ErrorState`: the check in a hairline disc, a
 * title, an optional body and an optional action. It fills the body of the
 * success dialog that `MutationModal` fades in once work finishes, or a whole
 * screen as a confirmation between steps. An outcome that is not a dialog
 * ("Saved", "Link copied") is a toast, never an inline block.
 *
 * @example
 * ```tsx
 * <SuccessState
 *   title={t`Server config updated`}
 *   body={t`Clients sync on the next sync tick.`}
 * />
 * ```
 */
export function SuccessState(props: SuccessStateProps): JSX.Element {
  return (
    <StateBlock
      variant="fill"
      role="status"
      dataSet={{ component: 'SuccessState', ...props.dataSet }}
    >
      <StateBlockIcon icon={props.icon ?? CircleCheckIcon} tone="success" />
      <p class="text textSubtitle text-center w-full">{props.title}</p>
      <Show when={props.body !== undefined && props.body !== null}>
        <p class="text textBody text-text-secondary text-center w-full">
          {props.body}
        </p>
      </Show>
      <Show when={props.action}>
        {(action) => (
          <StateBlockActions>
            <Button
              title={action().label}
              intent="primary"
              size="md"
              onClick={() => action().onClick()}
            />
          </StateBlockActions>
        )}
      </Show>
    </StateBlock>
  );
}
