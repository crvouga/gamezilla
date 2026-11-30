import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';

export type TabStripItem = {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconComponent | undefined;
  readonly onClose?: (() => void) | undefined;
};
