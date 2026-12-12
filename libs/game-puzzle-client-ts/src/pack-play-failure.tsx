import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

type PackPlayFailureProps = {
  failure: string | null;
  onRetry: () => void;
};

export function PackPlayFailureNotice(
  props: PackPlayFailureProps
): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={props.failure !== null}>
      <ErrorState
        variant="compact"
        title={t`The puzzle was not started`}
        body={props.failure ?? ''}
        retry={{ onClick: () => props.onRetry() }}
        dataSet={{ testid: 'content-play-failed' }}
      />
    </Show>
  );
}

export function PackPlayFailure(props: PackPlayFailureProps): JSX.Element {
  return (
    <ToastStack>
      <PackPlayFailureNotice failure={props.failure} onRetry={props.onRetry} />
    </ToastStack>
  );
}
