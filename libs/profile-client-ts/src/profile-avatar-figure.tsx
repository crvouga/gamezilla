import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';

export function ProfileAvatarFigure(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical role="img" aria-label={t`Your avatar`}>
      {props.children}
    </StackVertical>
  );
}
