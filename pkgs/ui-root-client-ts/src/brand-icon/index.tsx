import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { IconSizeToken } from '@pkgs/ui-root-shared-ts/token-names';
import { dynamic, type JSX } from '@solidjs/web';
import type { Component } from 'solid-js';
import {
  AppleBrandLogo,
  type BrandIconSvgProps,
  DevIdpBrandLogo,
  GoogleBrandLogo,
} from '../brand-logos/index';
import { iconEdge } from '../create-icon/index';

const BRAND_ICON_REGISTRY = {
  google: GoogleBrandLogo,
  apple: AppleBrandLogo,
  dev: DevIdpBrandLogo,
} as const satisfies Record<string, Component<BrandIconSvgProps>>;

export type BrandIconName = keyof typeof BRAND_ICON_REGISTRY;

export type BrandIconProps = {
  name: BrandIconName;
  /** Square size: an icon step. Defaults to `md` (20). */
  size?: IconSizeToken | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `BrandIcon` -- third-party brand logo primitive (Google, etc.). Preserves each vendor’s mandated colors; never desaturates or theme-tints the mark.
 *
 * @example
 * ```tsx
 * <BrandIcon name="google" size="md" />
 * ```
 */
export function BrandIcon(props: BrandIconProps): JSX.Element {
  const Logo = dynamic(() => BRAND_ICON_REGISTRY[props.name]);
  return (
    <span
      class="box inline-flex items-center justify-center"
      {...dataAttrs({
        component: 'BrandIcon',
        brand: props.name,
        ...props.dataSet,
      })}
    >
      <Logo size={iconEdge(props.size ?? 'md')} />
    </span>
  );
}
