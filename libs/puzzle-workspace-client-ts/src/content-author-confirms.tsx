import type { ContentAuthorWorkspace } from '@libs/puzzle-draft-client-ts/use-content-author-workspace';
import type { ContentAuthorPublication } from '@libs/puzzle-publication-client-ts/author-publication';
import type { JSX } from '@solidjs/web';
import { ContentCopyConfirm } from './content-author-copies-list';
import { ContentWithdrawConfirm } from './content-withdraw';

/**
 * The builder's confirmation dialogs, owned by its shell so each survives
 * the small screen under it changing: withdrawing the publication,
 * continuing from another kept copy.
 */
export function ContentAuthorConfirms(props: {
  workspace: ContentAuthorWorkspace;
  disabled: boolean;
  publication: ContentAuthorPublication;
}): JSX.Element {
  return (
    <>
      <ContentWithdrawConfirm
        visible={props.workspace.withdrawing()}
        title={props.workspace.writer.body().title}
        onClose={() => props.workspace.setWithdrawing(false)}
        onWithdraw={props.publication.withdraw}
      />
      <ContentCopyConfirm
        visible={props.workspace.copyChoice.visible()}
        title={props.workspace.copyChoice.title()}
        disabled={props.disabled || props.workspace.writer.dirty()}
        onClose={props.workspace.copyChoice.close}
        onChoose={props.workspace.copyChoice.choose}
      />
    </>
  );
}
