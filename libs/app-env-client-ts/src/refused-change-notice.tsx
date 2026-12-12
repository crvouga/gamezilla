import { Handles } from '@libs/test-ids-shared-ts/handles';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useUnheardRefusals } from '@pkgs/sync-engine-client-ts/use-unheard-refusals';
import type { WriteRefusal } from '@pkgs/sync-engine-client-ts/write-outcome-reads';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, createSignal, For, Show } from 'solid-js';

import { isRefusedChangeToldInContext } from './refused-changes-told-in-context';

export type RefusedChanges = {
  readonly refusals: Accessor<readonly WriteRefusal[]>;
  readonly dismiss: (refusal: WriteRefusal) => void;
};

export function useRefusedChanges(
  tells: (mutationName: string | null) => boolean,
  toldElsewhere: (code: string) => boolean = () => false
): RefusedChanges {
  const unheard = useUnheardRefusals();
  const [dismissed, setDismissed] = createSignal<ReadonlySet<string>>(
    new Set()
  );
  const refusals = createMemo(() =>
    unheard
      .refusals()
      .filter(
        (refusal) =>
          tells(refusal.mutationName) &&
          !toldElsewhere(refusal.code) &&
          !dismissed().has(refusal.mutationId)
      )
  );
  return {
    refusals,
    dismiss: (refusal) => {
      setDismissed((prev) => new Set([...prev, refusal.mutationId]));
      void unheard.acknowledge(refusal);
    },
  };
}

export const RefusedChangeCard = deferredComponent(
  () => import('./refused-change-card'),
  'RefusedChangeCard',
  { fallback: () => null }
);

/** The oldest unheard refusal among `mutations`, or nothing. */
export function RefusedChangeNotice(props: {
  readonly mutations: readonly string[];
  readonly toldElsewhere?: readonly string[] | undefined;
}): JSX.Element {
  const changes = useRefusedChanges(
    (name) => name !== null && props.mutations.includes(name),
    (code) => props.toldElsewhere?.includes(code) === true
  );
  return (
    <ToastStack dataSet={{ testid: Handles.refusedChangesHere }}>
      <Show when={changes.refusals()[0]} keyed>
        {(refusal) => (
          <RefusedChangeCard
            refusal={refusal}
            onDismiss={() => changes.dismiss(refusal)}
          />
        )}
      </Show>
    </ToastStack>
  );
}

/** Every unheard refusal no screen tells in context, each dismissible. */
export function OtherRefusedChanges(): JSX.Element {
  const changes = useRefusedChanges(
    (name) => !isRefusedChangeToldInContext(name)
  );
  return (
    <ToastStack dataSet={{ testid: Handles.refusedChangesElsewhere }}>
      <For each={changes.refusals()}>
        {(refusal) => (
          <RefusedChangeCard
            refusal={refusal}
            onDismiss={() => changes.dismiss(refusal)}
          />
        )}
      </For>
    </ToastStack>
  );
}
