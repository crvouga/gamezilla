type MultiAppSolidDomSessionFactory =
  typeof import('@pkgs/ui-testing-solid-dom-client-ts/multi-app-solid-dom-session')['createMultiAppSolidDomSession'];

export function loadSolidDomSessionFactory(): Promise<MultiAppSolidDomSessionFactory> {
  return Promise.reject(
    new Error('Solid DOM session factory is bun:test-only')
  );
}
