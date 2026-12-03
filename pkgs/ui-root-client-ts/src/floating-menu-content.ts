import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import type { IconComponent } from './create-icon/index';
import type { UiCue } from './theme-context/index';

export type FloatingMenuHeaderSpec = {
  title: JSX.Element;
  subtitle?: JSX.Element | undefined;
  avatar?: JSX.Element | undefined;
  badge?: JSX.Element | undefined;
};

export type FloatingMenuItemRow = {
  type: 'item';
  id: string;
  label: JSX.Element;
  subtitle?: JSX.Element | undefined;
  icon: IconComponent;
  leading?: JSX.Element | undefined;
  trailing?: JSX.Element | undefined;
  onClick?: (() => void) | undefined;
  disabled?: boolean | undefined;
  tone?: 'default' | 'destructive' | undefined;
  cue?: UiCue | undefined;
  'aria-label'?: string | undefined;
  dataSet?: ComponentDataSet | undefined;
};

export type FloatingMenuDividerRow = {
  type: 'divider';
  id: string;
};

export type FloatingMenuContentRow =
  | FloatingMenuItemRow
  | FloatingMenuDividerRow;

export type FloatingMenuContent = {
  header?: FloatingMenuHeaderSpec | undefined;
  rows: readonly FloatingMenuContentRow[];
};
