import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import type { JSX } from '@solidjs/web';

export function ContentWithdrawConfirm(props: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onWithdraw: () => Promise<void>;
}): JSX.Element {
  return (
    <MutationModal
      visible={props.visible}
      dataSet={{ testid: 'content-withdraw-dialog' }}
      onClose={() => props.onClose()}
      title={
        props.title.trim() === '' ? (
          <Trans>Withdraw this publication?</Trans>
        ) : (
          <Trans>Withdraw “{props.title.trim()}”?</Trans>
        )
      }
      message={
        <Trans>
          People will no longer find it to play. Saved attempts and earlier pack
          editions keep their content, and you can publish it again later.
        </Trans>
      }
      submitLabel={<Trans>Withdraw</Trans>}
      variant="destructive"
      successTitle={<Trans>Withdrawal saved</Trans>}
      operation={() => props.onWithdraw()}
      submitDataSet={{ testid: 'content-withdraw-confirm' }}
      cancelDataSet={{ testid: 'content-withdraw-dismiss' }}
      dismissDataSet={{ testid: 'content-withdraw-dismiss' }}
    />
  );
}
