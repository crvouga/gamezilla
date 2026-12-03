// @io-wall-ok platform
export function writeClipboardText(text: string): Promise<void> {
  const clipboard = (
    globalThis as {
      navigator?: { clipboard?: { writeText(t: string): Promise<void> } };
    }
  ).navigator?.clipboard;
  if (clipboard === undefined) return Promise.resolve();
  return clipboard.writeText(text);
}
