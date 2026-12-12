import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ClipboardCopy } from '@pkgs/ui-root-client-ts/copy-to-clipboard-field';
import { CopyToClipboardField } from '@pkgs/ui-root-client-ts/copy-to-clipboard-field';
import { MenuSectionContent } from '@pkgs/ui-root-client-ts/menu-section';
import type { JSX } from '@solidjs/web';

export type AccountDeviceIdFieldProps = {
  readonly deviceId: string;
  /** Writes the id to the clipboard. */
  readonly copy: ClipboardCopy;
};

/** Copy-to-clipboard field for the device id. */
export function AccountDeviceIdField(
  props: AccountDeviceIdFieldProps
): JSX.Element {
  const { t } = useLingui();
  return (
    <MenuSectionContent>
      <CopyToClipboardField
        label={<Trans>Device ID</Trans>}
        helperText={t`Stable per-device identifier; tap to copy`}
        value={props.deviceId}
        copy={(text) => props.copy(text)}
      />
    </MenuSectionContent>
  );
}
