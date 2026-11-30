/** @jsxImportSource @solidjs/web */

import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import type { Component } from 'solid-js';
import {
  AppleBrandLogo,
  type BrandIconSvgProps,
  DevIdpBrandLogo,
  GoogleBrandLogo,
} from '../brand-logos/index';

const BRAND_ICON_REGISTRY = {
  google: GoogleBrandLogo,
  apple: AppleBrandLogo,
  dev: DevIdpBrandLogo,
} as const satisfies Record<string, Component<BrandIconSvgProps>>;

export type BrandIconName = keyof typeof BRAND_ICON_REGISTRY;

export type BrandIconProps = {
  name: BrandIconName;
  /** Square size in pixels. Defaults to 20. */
  size?: number | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `BrandIcon` -- third-party brand logo primitive (Google, etc.). Preserves each vendor’s mandated colors; never desaturates or theme-tints the mark.
 *
 * @example
 * ```tsx
 * <BrandIcon name="google" size={20} />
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
      <Logo size={props.size ?? 20} />
    </span>
  );
}
