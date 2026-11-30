import type { JSX } from '@solidjs/web';

export type TextCasing = 'none' | 'lowercase' | 'uppercase' | 'capitalize';

export const defaultTextCasing: TextCasing = 'none';

export function textCasingToStyle(casing: TextCasing): JSX.CSSProperties {
  return {
    'text-transform': casing === 'none' ? 'none' : casing,
  };
}
