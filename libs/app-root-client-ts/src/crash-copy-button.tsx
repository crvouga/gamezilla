import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { CopyIcon } from '@pkgs/ui-root-client-ts/icons';
import type { JSX } from '@solidjs/web';

/**
 * "Copy error". How the copy went is a toast, said by the caller that does
 * the copying; the button only waits while it is under way.
 */
export function CrashCopyButton(props: {
  readonly copying: boolean;
  readonly onCopy: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Button
      title={t`Copy error`}
      icon={CopyIcon}
      intent="neutral"
      variant="ghost"
      disabled={props.copying}
      onClick={() => props.onCopy()}
    />
  );
}
