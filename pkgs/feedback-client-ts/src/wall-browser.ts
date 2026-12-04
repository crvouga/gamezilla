import type { BrowserPort, EditCommand } from './ports';

const SEARCH = 'https://duckduckgo.com/?q=';

type HostWindow = Window & typeof globalThis;

type HistoryNavigation = {
  readonly canGoBack?: boolean;
  readonly canGoForward?: boolean;
};

function isHistoryNavigation(value: unknown): value is HistoryNavigation {
  return typeof value === 'object' && value !== null;
}

function historyNavigation(window: Window): HistoryNavigation | undefined {
  const navigation: unknown =
    'navigation' in window ? window.navigation : undefined;
  return isHistoryNavigation(navigation) ? navigation : undefined;
}

async function asPng(window: Window, url: string): Promise<Blob> {
  const response = await window.fetch(url);
  const bitmap = await window.createImageBitmap(await response.blob());
  const canvas = window.document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('No picture'))),
      'image/png'
    )
  );
}

async function copyPicture(window: HostWindow, url: string): Promise<boolean> {
  try {
    const png = await asPng(window, url);
    await window.navigator.clipboard.write([
      new window.ClipboardItem({ 'image/png': png }),
    ]);
    return true;
  } catch {
    return false;
  }
}

function clipboardOf(navigator: Navigator): Clipboard | undefined {
  return navigator.clipboard;
}

function clipboardPort(
  window: HostWindow
): Pick<BrowserPort, 'writeText' | 'readText' | 'copyImage'> {
  const { navigator } = window;
  return {
    writeText: (text) =>
      navigator.clipboard.writeText(text).then(
        () => true,
        () => false
      ),
    readText: () => {
      const clipboard = clipboardOf(navigator);
      return clipboard
        ? clipboard.readText().catch(() => null)
        : Promise.resolve(null);
    },
    copyImage: (url) => copyPicture(window, url),
  };
}

function editingPort(
  document: Document
): Pick<BrowserPort, 'edit' | 'insertText'> {
  const command = (name: string, value?: string): boolean => {
    try {
      // oxlint-disable-next-line typescript/no-deprecated
      return document.execCommand(name, false, value);
    } catch {
      return false;
    }
  };
  return {
    edit: (name: EditCommand) => command(name),
    insertText: (text) => command('insertText', text),
  };
}

function linkingPort(
  window: HostWindow
): Pick<BrowserPort, 'saveImage' | 'openInNewTab' | 'search' | 'follow'> {
  const { document, location } = window;
  return {
    saveImage(url) {
      const link = document.createElement('a');
      link.href = url;
      link.download =
        new URL(url, location.href).pathname.split('/').pop() ?? '';
      link.click();
    },
    openInNewTab: (url) => void window.open(url, '_blank', 'noopener'),
    search: (words) =>
      void window.open(
        `${SEARCH}${encodeURIComponent(words)}`,
        '_blank',
        'noopener'
      ),
    follow: (link) => {
      if (link instanceof HTMLElement) link.click();
    },
  };
}

function travelPort(
  window: HostWindow
): Pick<
  BrowserPort,
  'history' | 'back' | 'forward' | 'reload' | 'print' | 'pageUrl'
> {
  const { history, location } = window;
  const navigation = historyNavigation(window);
  return {
    history: () => ({
      back: navigation?.canGoBack ?? history.length > 1,
      forward: navigation?.canGoForward ?? true,
    }),
    back: () => history.back(),
    forward: () => history.forward(),
    reload: () => location.reload(),
    print: () => window.print(),
    pageUrl: () => location.href,
  };
}

export function browserPort(window: HostWindow): BrowserPort {
  return {
    ...clipboardPort(window),
    ...editingPort(window.document),
    ...linkingPort(window),
    ...travelPort(window),
  };
}
