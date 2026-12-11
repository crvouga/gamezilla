import type { CancellationFeedback } from '@libs/billing-shared-ts/cancellation-feedback';
import { createSignal } from 'solid-js';
import {
  CancellationFeedbackForm,
  type CancellationFeedbackFormProps,
} from './cancellation-feedback-form';

export function CancellationFeedbackExample(props: {
  readonly online?: boolean;
  readonly fail?: boolean;
  readonly saved?: CancellationFeedback;
  readonly delivery?: CancellationFeedbackFormProps['delivery'];
}) {
  const [saved, setSaved] = createSignal<CancellationFeedback | null>(
    () => props.saved ?? null
  );
  return (
    <CancellationFeedbackForm
      saved={saved()}
      online={props.online ?? true}
      delivery={props.delivery ?? null}
      onSave={async (answer) => {
        if (props.fail)
          throw new Error('Feedback storage is temporarily unavailable');
        setSaved(answer);
      }}
    />
  );
}
