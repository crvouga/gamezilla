import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createRenderEffect, For, untrack } from 'solid-js';
import type { MutationFace, MutationStepProps } from '../mutation-step/index';
import { useMutationStep } from '../mutation-step/index';
import { ResponsiveSurface } from '../responsive-surface/index';

export { resolveMutationSurfaceClose } from '../mutation-step/index';

export type MutationModalProps = MutationStepProps & {
  visible: boolean;
  /** Stable surface-stack id; keeps this dialog above remounting underlays. */
  stackId?: string | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

const FACES: readonly MutationFace[] = ['idle', 'loading', 'success', 'error'];

/**
 * `MutationModal` -- a mutation as a short run of dialogs.
 *
 * The confirm (or the form) is one centered dialog. Pressing its action
 * closes it and fades in a new dialog for what happens next: the wait (only
 * if it is long enough to notice), then the outcome, success or failure.
 * Each is a dialog of its own, so nothing inside a dialog ever swaps its
 * content, resizes or glides. Closing dismisses the observation without
 * cancelling the operation. This is the canonical surface for destructive
 * confirms (sign out, stop space) and small form mutations (rename).
 *
 * Always a centered modal via {@link ResponsiveSurface} `presentation="modal"`
 * (never a bottom sheet), `small`. A pure confirmation keeps a further inset
 * on a phone, so stacked over another surface it never reads as the same
 * panel; a form (`children`, a rename) takes the phone's full dialog width
 * so its field has room.
 *
 * The phases come from `useMutationLifecycle` (shared with
 * `useMutationButton`): a failure offers Try again, which runs the same
 * operation with whatever the caller's form holds.
 *
 * @example
 * ```tsx
 * <MutationModal
 *   visible={open()}
 *   onClose={close}
 *   title={<Trans>Stop space?</Trans>}
 *   message={<Trans>Everyone will leave. This cannot be undone.</Trans>}
 *   submitLabel={<Trans>Stop space</Trans>}
 *   variant="destructive"
 *   operation={() => stopSpace(spaceId)}
 *   successTitle={<Trans>Space stopped</Trans>}
 * />
 * ```
 */
export function MutationModal(props: MutationModalProps): JSX.Element {
  const step = useMutationStep(props);
  createRenderEffect(
    () => props.visible,
    (visible) => {
      if (visible && untrack(step.phase) !== 'loading') step.reset();
    }
  );
  return (
    <>
      <For each={FACES}>
        {(face) => (
          <ResponsiveSurface
            visible={props.visible && step.face() === face}
            onClose={step.close}
            closable
            title={step.title(face)}
            presentation="modal"
            size="small"
            inset={!('children' in props)}
            stackId={
              props.stackId === undefined
                ? undefined
                : `${props.stackId}:${face}`
            }
            cues={{
              get open() {
                return face === 'idle' ? 'modal-open' : undefined;
              },
              get close() {
                return props.visible ? undefined : 'modal-close';
              },
            }}
            dataSet={{
              component: 'MutationModal',
              phase: face,
              ...props.dataSet,
            }}
          >
            <step.Face face={face} />
          </ResponsiveSurface>
        )}
      </For>
    </>
  );
}
