import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import type { JSX } from '@solidjs/web';

export type WindowPanel = {
  readonly id: string;
  readonly title: string;
  readonly icon?: IconComponent | undefined;
  readonly closable?: boolean | undefined;
  readonly content: () => JSX.Element;
};

export const WINDOW_TAB_BAR_HEIGHT = 46;

export const WINDOW_GAP = 24;

export const NARROW_WINDOW_WIDTH = 224;

export const TINY_WINDOW_WIDTH = 64;

export type WindowControlRoom = 'full' | 'menu' | 'none';
