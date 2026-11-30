export function isProductionSource(path: string): boolean {
  const normalized = path.replaceAll('\\', '/');
  return (
    !/\.(test|stories|example)\.[cm]?[jt]sx?$/.test(normalized) &&
    !normalized.includes('/storybook/')
  );
}
