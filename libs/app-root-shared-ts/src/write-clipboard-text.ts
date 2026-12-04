// @io-wall-ok platform
export function writeClipboardText(text: string): Promise<void> {
  const clipboard: Clipboard | undefined =
    typeof navigator === 'undefined' ? undefined : navigator.clipboard;
  if (clipboard === undefined) return Promise.resolve();
  return clipboard.writeText(text);
}
