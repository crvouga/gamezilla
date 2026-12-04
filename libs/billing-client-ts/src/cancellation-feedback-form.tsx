import type {
  CancellationFeedback,
  CancellationReason,
} from '@libs/billing-shared-ts/cancellation-feedback';
import { CANCELLATION_COMMENT_LIMIT } from '@libs/billing-shared-ts/cancellation-feedback';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { FormField } from '@pkgs/ui-root-client-ts/form-field';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { Textarea } from '@pkgs/ui-root-client-ts/textarea';
import {
  type UseMutationButtonResult,
  useMutationButton,
} from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createEffect,
  createSignal,
  Show,
  untrack,
} from 'solid-js';

export type CancellationFeedbackFormProps = {
  readonly saved: CancellationFeedback | null;
  readonly online: boolean;
  readonly delivery?: 'pending' | 'confirmed' | 'rejected' | null;
  readonly onSave: (answer: CancellationFeedback) => Promise<void>;
};

/** Optional feedback after cancellation; saving never controls billing actions. */
export function CancellationFeedbackForm(
  props: CancellationFeedbackFormProps
): JSX.Element {
  const [reason, setReason] = createSignal<CancellationReason>('');
  const [comment, setComment] = createSignal('');
  const [dirty, setDirty] = createSignal(false);
  createEffect(
    () => props.saved,
    (saved) => {
      if (saved === null || untrack(dirty)) return;
      setReason(saved.reason);
      setComment(saved.comment);
    }
  );
  const save = useSaveFeedbackButton(props, reason, comment, setDirty);
  createEffect(
    () => props.delivery === 'rejected',
    (rejected) => {
      if (rejected) save.reset();
    }
  );
  const markEdited = (): void => {
    save.reset();
    setDirty(true);
  };
  return (
    <StackVertical gap="md" testId="billing-cancellation-feedback">
      <CancellationFeedbackIntro />
      <CancellationAnswerFields
        reason={reason()}
        comment={comment()}
        disabled={save.feedback() === 'loading'}
        onReasonChange={(value) => {
          markEdited();
          setReason(value);
        }}
        onCommentChange={(value) => {
          markEdited();
          setComment(value);
        }}
      />
      <Button
        {...save.buttonProps}
        dataSet={{ testid: 'billing-feedback-save' }}
      />
      <CancellationFeedbackMessages
        saveError={save.error()}
        saved={props.saved}
        dirty={dirty()}
        delivery={props.delivery}
        online={props.online}
      />
    </StackVertical>
  );
}

function useSaveFeedbackButton(
  props: CancellationFeedbackFormProps,
  reason: Accessor<CancellationReason>,
  comment: Accessor<string>,
  setDirty: (dirty: boolean) => void
): UseMutationButtonResult {
  const { t } = useLingui();
  return useMutationButton({
    operation: async () => {
      await props.onSave({ reason: reason(), comment: comment() });
      setDirty(false);
    },
    get labels() {
      return {
        idle: t`Save feedback`,
        loading: t`Saving…`,
        success: t`Saved`,
        error: t`Try saving again`,
      };
    },
  });
}

function CancellationFeedbackIntro(): JSX.Element {
  return (
    <>
      <H2>
        <Trans>Help us improve Plus</Trans>
      </H2>
      <P>
        <Trans>
          Your cancellation is already arranged. Sharing a reason or comment is
          optional and will not change it.
        </Trans>
      </P>
    </>
  );
}

function CancellationFeedbackMessages(props: {
  readonly saveError: Error | null;
  readonly saved: CancellationFeedback | null;
  readonly dirty: boolean;
  readonly delivery: CancellationFeedbackFormProps['delivery'];
  readonly online: boolean;
}): JSX.Element {
  return (
    <>
      <Show when={props.saveError !== null || props.delivery === 'rejected'}>
        <P role="alert">
          <Trans>
            Your feedback could not be saved. Your answer is still here. Try
            saving again; your cancellation is unchanged.
          </Trans>
        </P>
      </Show>
      <Show
        when={
          props.saved !== null && !props.dirty && props.delivery !== 'rejected'
        }
      >
        <P role="status" testId="billing-feedback-saved">
          <Show
            when={props.delivery === 'pending'}
            fallback={
              <Trans>Feedback saved. Thank you for helping us improve.</Trans>
            }
          >
            <Trans>
              Feedback saved on this device. Waiting to share it with the team.
            </Trans>
          </Show>
        </P>
      </Show>
      <Show when={!props.online}>
        <P role="status">
          <Trans>
            You are offline. Saved feedback will be shared when your connection
            returns.
          </Trans>
        </P>
      </Show>
    </>
  );
}

function CancellationAnswerFields(props: {
  readonly reason: CancellationReason;
  readonly comment: string;
  readonly disabled: boolean;
  readonly onReasonChange: (value: CancellationReason) => void;
  readonly onCommentChange: (value: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <CancellationReasonSelect
        value={props.reason}
        disabled={props.disabled}
        onChange={props.onReasonChange}
      />
      <FormField
        label={t`Comment (optional)`}
        help={t`Please leave out payment details or other sensitive information.`}
      >
        {() => (
          <Textarea
            value={props.comment}
            onValueChange={props.onCommentChange}
            disabled={props.disabled}
            maxLength={CANCELLATION_COMMENT_LIMIT}
            showCount
            testId="billing-feedback-comment"
          />
        )}
      </FormField>
    </>
  );
}

function CancellationReasonSelect(props: {
  readonly value: CancellationReason;
  readonly disabled: boolean;
  readonly onChange: (value: CancellationReason) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Select<CancellationReason>
      label={t`Reason (optional)`}
      disabled={props.disabled}
      value={props.value}
      onValueChange={props.onChange}
      triggerDataSet={{ testid: 'billing-feedback-reason' }}
      options={[
        {
          value: '',
          label: t`Prefer not to say`,
          dataSet: { testid: 'billing-feedback-option-none' },
        },
        {
          value: 'price',
          label: t`Too expensive`,
          dataSet: { testid: 'billing-feedback-option-price' },
        },
        {
          value: 'missing features',
          label: t`Missing features`,
          dataSet: { testid: 'billing-feedback-option-missing-features' },
        },
        {
          value: 'difficulty using the app',
          label: t`Difficult to use`,
          dataSet: {
            testid: 'billing-feedback-option-difficulty-using-the-app',
          },
        },
        {
          value: 'low usage',
          label: t`Not using it enough`,
          dataSet: { testid: 'billing-feedback-option-low-usage' },
        },
        {
          value: 'switching products',
          label: t`Using something else`,
          dataSet: { testid: 'billing-feedback-option-switching-products' },
        },
        {
          value: 'other',
          label: t`Another reason`,
          dataSet: { testid: 'billing-feedback-option-other' },
        },
      ]}
    />
  );
}
