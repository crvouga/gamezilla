export function reloadApp(): void {
  if (typeof location === 'undefined') return;
  location.reload();
}

export function openAppAt(path: string): void {
  if (typeof location === 'undefined') return;
  location.assign(path);
}
