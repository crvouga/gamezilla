import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type {
  MutationStep,
  MutationStepProps,
} from '@pkgs/ui-root-client-ts/mutation-step';
import { useMutationStep } from '@pkgs/ui-root-client-ts/mutation-step';
import { NameText } from '@pkgs/ui-root-client-ts/name-text';
import { Text } from '@pkgs/ui-root-client-ts/text';

export type RemoveSpacePersonStepProps = {
  readonly name: string;
  readonly onClose: () => void;
  readonly operation: () => Promise<void>;
};

export function removeSpacePersonCopy(
  props: RemoveSpacePersonStepProps
): MutationStepProps {
  return {
    onClose: () => props.onClose(),
    get title() {
      return <Trans>Remove person?</Trans>;
    },
    get subject() {
      return <NameText name={props.name} />;
    },
    get message() {
      return (
        <Trans>
          They will leave this space. They can choose to join again through the
          space link.
        </Trans>
      );
    },
    get submitLabel() {
      return <Trans>Remove person</Trans>;
    },
    variant: 'destructive',
    operation: () => props.operation(),
    get loadingLabel() {
      return <Trans>Removing…</Trans>;
    },
    get successTitle() {
      return (
        <Text
          variant="inherit"
          dataSet={{ testid: Handles.spaceRemoveSuccess }}
        >
          <Trans>{props.name} removed</Trans>
        </Text>
      );
    },
    get successBody() {
      return (
        <Trans>
          The space stays open. They can join again through its link.
        </Trans>
      );
    },
    get errorTitle() {
      return <Trans>Couldn't remove person</Trans>;
    },
    submitDataSet: { testid: Handles.spaceRemoveConfirm },
    dismissDataSet: { testid: Handles.spaceMutationDismiss },
  };
}

export function useRemoveSpacePersonStep(
  props: RemoveSpacePersonStepProps
): MutationStep {
  return useMutationStep(removeSpacePersonCopy(props));
}
