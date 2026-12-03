export function chromeDocumentLoad(view: EventTarget) {
  let mainFrame: string | undefined;
  let loading = false;
  let navigation = 0;
  function frameId(event: Event): string | undefined {
    const data: unknown = event instanceof MessageEvent ? event.data : null;
    return data !== null &&
      typeof data === 'object' &&
      'frameId' in data &&
      typeof data.frameId === 'string'
      ? data.frameId
      : undefined;
  }
  view.addEventListener('Page.frameStartedLoading', (event) => {
    const id = frameId(event);
    if (id === undefined) return;
    mainFrame ??= id;
    if (id === mainFrame) {
      navigation++;
      loading = true;
    }
  });
  view.addEventListener('Page.domContentEventFired', () => {
    loading = false;
  });
  view.addEventListener('Page.frameStoppedLoading', (event) => {
    if (mainFrame !== undefined && frameId(event) === mainFrame)
      loading = false;
  });
  return () => ({ loading, navigation });
}
