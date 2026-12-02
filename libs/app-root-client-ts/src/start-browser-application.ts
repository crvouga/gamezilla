import { PRODUCT_NAME } from '@libs/product-identity-shared-ts/product-identity';

export type BrowserApplicationStarter = {
  readonly load: () => Promise<unknown>;
  readonly refreshAssets: () => Promise<void>;
  readonly recoveryAttempted: () => boolean;
  readonly markRecoveryAttempted: () => void;
  readonly clearRecoveryAttempted: () => void;
  readonly reload: () => void;
  readonly showFailure: (error: unknown) => void;
};

export async function startBrowserApplication(
  starter: BrowserApplicationStarter
): Promise<void> {
  try {
    await starter.load();
    starter.clearRecoveryAttempted();
  } catch (error) {
    if (!starter.recoveryAttempted()) {
      starter.markRecoveryAttempted();
      await starter.refreshAssets();
      starter.reload();
      return;
    }
    starter.showFailure(error);
    throw error;
  }
}

export function startupFailureReference(
  build: string,
  createId: () => string
): string {
  const release = build.length > 0 ? build.slice(0, 7) : 'unknown';
  return `${release}-${createId().replaceAll('-', '').slice(0, 8)}`;
}

function element<K extends keyof HTMLElementTagNameMap>(
  document: Document,
  tag: K,
  className: string,
  text: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export function showBrowserStartupFailure(args: {
  readonly document: Document;
  readonly reload: () => void;
  readonly development: boolean;
  readonly reference: string;
  readonly error?: unknown;
}): void {
  args.document.dispatchEvent(
    new CustomEvent('product-crash', {
      detail: `App startup failed. Reference: ${args.reference}`,
    })
  );
  const shell = args.document.querySelector<HTMLElement>(
    '[data-startup-shell]'
  );
  if (shell === null) return;

  shell.setAttribute('role', 'alert');
  shell.setAttribute('aria-label', `${PRODUCT_NAME} failed to start`);
  shell.classList.add('startup-shell-failed');

  const mark = element(args.document, 'span', 'startup-shell-mark', '!');
  mark.setAttribute('aria-hidden', 'true');
  const title = element(
    args.document,
    'strong',
    '',
    args.development
      ? `${PRODUCT_NAME} could not start`
      : `${PRODUCT_NAME} couldn’t open`
  );
  const guidance = element(
    args.document,
    'span',
    'startup-shell-guidance',
    args.development
      ? 'Vite may still be preparing the page.'
      : 'Something stopped the app from loading. Check your connection, then reload. Anything already saved on this device is kept.'
  );
  const parts: HTMLElement[] = [mark, title, guidance];
  if (args.development) {
    parts.push(
      element(
        args.document,
        'code',
        'startup-shell-detail',
        args.error instanceof Error
          ? args.error.message
          : String(args.error ?? 'Unknown startup error')
      )
    );
  }
  parts.push(
    element(
      args.document,
      'code',
      'startup-shell-detail',
      `Reference: ${args.reference}`
    )
  );
  const reload = element(
    args.document,
    'button',
    'startup-shell-reload',
    'Reload'
  );
  reload.type = 'button';
  reload.addEventListener('click', args.reload);
  parts.push(reload);

  shell.replaceChildren(...parts);
}
