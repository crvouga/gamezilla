import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { ColorScheme } from '@pkgs/ui-root-shared-ts/colors-types';
import type { BrandIconName } from '../brand-icon/index';

export type SocialSignInProvider = 'google' | 'apple' | 'dev';

export type SocialSignInButtonAction = 'signIn' | 'signUp' | 'continue';

export type SocialButtonPalette = {
  fill: string;
  stroke: string | null;
  font: string;
};

export type SocialProviderSpec = {
  brandIcon: BrandIconName;
  palette: Readonly<Record<ColorScheme, SocialButtonPalette>>;
  defaultLabels: Record<SocialSignInButtonAction, MessageDescriptor>;
  loadingLabel: MessageDescriptor;
};

const GOOGLE_SPEC: SocialProviderSpec = {
  brandIcon: 'google',
  palette: {
    dark: { fill: '#131314', stroke: '#8E918F', font: '#E3E3E3' },
    light: { fill: '#FFFFFF', stroke: '#747775', font: '#1F1F1F' },
  },
  defaultLabels: {
    signIn: msg`Sign in with Google`,
    signUp: msg`Sign up with Google`,
    continue: msg`Continue with Google`,
  },
  loadingLabel: msg`Signing in…`,
};

const APPLE_SPEC: SocialProviderSpec = {
  brandIcon: 'apple',
  palette: {
    dark: { fill: '#FFFFFF', stroke: null, font: '#000000' },
    light: { fill: '#000000', stroke: null, font: '#FFFFFF' },
  },
  defaultLabels: {
    signIn: msg`Sign in with Apple`,
    signUp: msg`Sign up with Apple`,
    continue: msg`Continue with Apple`,
  },
  loadingLabel: msg`Signing in…`,
};

const DEV_PALETTE: SocialButtonPalette = {
  fill: 'var(--ui-color-surface)',
  stroke: 'var(--ui-color-outline)',
  font: 'var(--ui-color-text)',
};

const DEV_SPEC: SocialProviderSpec = {
  brandIcon: 'dev',
  palette: {
    dark: DEV_PALETTE,
    light: DEV_PALETTE,
  },
  defaultLabels: {
    signIn: msg`Sign in with dev IDP`,
    signUp: msg`Sign up with dev IDP`,
    continue: msg`Continue with dev IDP`,
  },
  loadingLabel: msg`Signing in…`,
};

export const SOCIAL_PROVIDER_SPECS = {
  google: GOOGLE_SPEC,
  apple: APPLE_SPEC,
  dev: DEV_SPEC,
} as const satisfies Record<SocialSignInProvider, SocialProviderSpec>;
