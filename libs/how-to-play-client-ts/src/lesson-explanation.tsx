import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { LessonStep } from './lesson';

export function LessonExplanation(props: {
  readonly step: LessonStep;
  readonly complete: boolean;
}): JSX.Element {
  const { t } = useLingui();
  const detail = () => props.step.explanation?.();
  return (
    <Surface
      kind="panel"
      padding="sm"
      gap="sm"
      dataSet={{ testid: 'practice-explanation' }}
    >
      <P variant="caption" tone="secondary">
        {props.complete ? t`What you learned` : t`How it works`}
      </P>
      <P variant="bodyBold">{props.step.objective()}</P>
      <Show when={detail()}>{(text) => <P variant="body">{text()}</P>}</Show>
      <Show when={props.complete}>
        <P
          variant="body"
          tone="secondary"
          dataSet={{ testid: 'practice-takeaway' }}
        >
          {props.step.success()}
        </P>
      </Show>
    </Surface>
  );
}
