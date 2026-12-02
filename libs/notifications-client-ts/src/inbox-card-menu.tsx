import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ArchiveIcon, EllipsisIcon } from '@pkgs/ui-root-client-ts/icons';
import { OverflowMenuButton } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import type { JSX } from '@solidjs/web';

const MENU_DISC_SIZE = 'sm';
const MENU_WIDTH = 'sm';

/**
 * The card's "…" menu at its top trailing corner, holding Archive (set
 * this inbox item aside; it stays in the archived inbox). One small
 * ellipsis in the same place on every card, so the card's own answers
 * (Join, Decline, Open) are the only controls that call for attention.
 * The menu is named "More" for assistive technology; Archive keeps the
 * card's archive test id.
 */
export function InboxCardMenu(props: {
  /** The card's test id; the trigger and Archive are addressed from it. */
  readonly cardTestId: string;
  readonly onArchive: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <OverflowMenuButton
      aria-label={t`More`}
      icon={EllipsisIcon}
      size={MENU_DISC_SIZE}
      width={MENU_WIDTH}
      actions={[
        {
          id: 'archive',
          label: t`Archive`,
          icon: ArchiveIcon,
          cue: 'archive',
          onClick: () => props.onArchive(),
          dataSet: { testid: Handles.notificationsArchive(props.cardTestId) },
        },
      ]}
      dataSet={{ testid: Handles.notificationsCardMenu(props.cardTestId) }}
    />
  );
}
