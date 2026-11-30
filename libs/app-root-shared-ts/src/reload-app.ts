export function reloadApp(): void {
  const loc = (globalThis as { location?: { reload(): void } }).location;
  loc?.reload();
}

export function openAppAt(path: string): void {
  const loc = (globalThis as { location?: { assign(url: string): void } })
    .location;
  loc?.assign(path);
}
