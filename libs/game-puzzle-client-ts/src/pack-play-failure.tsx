import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export function PackPlayFailure(props: {
  failure: string | null;
  onRetry: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <ToastStack>
      <Show when={props.failure !== null}>
        <ErrorState
          variant="compact"
          title={t`The puzzle was not started`}
          body={props.failure ?? ''}
          retry={{ onClick: () => props.onRetry() }}
          dataSet={{ testid: 'content-play-failed' }}
        />
      </Show>
    </ToastStack>
  );
}
