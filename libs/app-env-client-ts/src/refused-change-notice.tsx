import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useUnheardRefusals } from '@pkgs/sync-engine-client-ts/use-unheard-refusals';
import type { WriteRefusal } from '@pkgs/sync-engine-client-ts/write-outcome-reads';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, createSignal, For, Show } from 'solid-js';
import {
  isRefusedChangeToldInContext,
  useRefusedChangeCopy,
} from './refused-change-copy';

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

/** One refused change: what was not saved, why, and a way to put it away. */
export function RefusedChangeCard(props: {
  readonly refusal: WriteRefusal;
  readonly onDismiss: () => void;
}): JSX.Element {
  const copy = useRefusedChangeCopy();
  return (
    <Notice
      tone="warning"
      onDismiss={() => props.onDismiss()}
      dataSet={{
        testid: Handles.refusedChange,
        mutation: props.refusal.mutationName ?? '',
        code: props.refusal.code,
      }}
    >
      <P variant="label" tone="inherit">
        {copy.title(props.refusal.mutationName, props.refusal.code)}
      </P>
      <P variant="inherit" tone="inherit">
        {copy.detail(props.refusal.code, props.refusal.meta)}
      </P>
    </Notice>
  );
}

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
    <Show when={changes.refusals()[0]} keyed>
      {(refusal) => (
        <RefusedChangeCard
          refusal={refusal}
          onDismiss={() => changes.dismiss(refusal)}
        />
      )}
    </Show>
  );
}

/** Every unheard refusal no screen tells in context, each dismissible. */
export function OtherRefusedChanges(): JSX.Element {
  const changes = useRefusedChanges(
    (name) => !isRefusedChangeToldInContext(name)
  );
  return (
    <For each={changes.refusals()}>
      {(refusal) => (
        <RefusedChangeCard
          refusal={refusal}
          onDismiss={() => changes.dismiss(refusal)}
        />
      )}
    </For>
  );
}
