import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { Gamepad2Icon } from '@pkgs/ui-root-client-ts/icons';
import type { JSX } from '@solidjs/web';

export function GameAreaExample(props: {
  readonly title: string;
}): JSX.Element {
  return (
    <EmptyState
      icon={Gamepad2Icon}
      title={props.title}
      body="The chosen game's own screen renders here."
    />
  );
}
