import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { WriteRefusal } from '@pkgs/sync-engine-client-ts/write-outcome-reads';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { useRefusedChangeCopy } from './refused-change-copy';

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
