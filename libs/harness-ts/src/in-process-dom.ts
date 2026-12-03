type MultiAppSolidDomSessionFactory =
  typeof import('@pkgs/ui-testing-solid-dom-client-ts/multi-app-solid-dom-session')['createMultiAppSolidDomSession'];

export async function loadSolidDomSessionFactory(): Promise<MultiAppSolidDomSessionFactory> {
  if (typeof globalThis.document === 'undefined') {
    throw new Error(
      'inProcessRuntime: Solid DOM session requires a `document` (bun:test preload installs happy-dom)'
    );
  }
  const mod = await import(
    '@pkgs/ui-testing-solid-dom-client-ts/multi-app-solid-dom-session'
  );
  return mod.createMultiAppSolidDomSession;
}
