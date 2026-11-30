export const PACKAGE_KINDS = ['app', 'lib', 'pkg', 'ui'] as const;
export type PackageKind = (typeof PACKAGE_KINDS)[number];

export const UI_PACKAGE_DIR = 'pkgs/ui-root-client-ts';
export const UI_PACKAGE_NAME = '@pkgs/ui-root-client-ts';

const TIER_KIND: Readonly<Record<string, PackageKind>> = {
  apps: 'app',
  libs: 'lib',
  pkgs: 'pkg',
};

export function packageKind(packageDir: string): PackageKind | undefined {
  const parts = packageDir.split('/');
  if (parts.length !== 2) return undefined;
  if (packageDir === UI_PACKAGE_DIR) return 'ui';
  return TIER_KIND[parts[0] ?? ''];
}

export function isComposer(kind: PackageKind): boolean {
  return kind === 'app' || kind === 'lib';
}
