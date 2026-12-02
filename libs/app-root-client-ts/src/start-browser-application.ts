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

type StartupFailureArgs = {
  readonly document: Document;
  readonly reload: () => void;
  readonly development: boolean;
  readonly reference: string;
  readonly error?: unknown;
};

function startupErrorDetail(error: unknown): string {
  return error instanceof Error
    ? error.message
    : String(error ?? 'Unknown startup error');
}

function startupFailureParts(args: StartupFailureArgs): HTMLElement[] {
  const { document, development } = args;
  const mark = element(document, 'span', 'startup-shell-mark', '!');
  mark.setAttribute('aria-hidden', 'true');
  const title = element(
    document,
    'strong',
    '',
    development
      ? `${PRODUCT_NAME} could not start`
      : `${PRODUCT_NAME} couldn’t open`
  );
  const guidance = element(
    document,
    'span',
    'startup-shell-guidance',
    development
      ? 'Vite may still be preparing the page.'
      : 'Something stopped the app from loading. Check your connection, then reload. Anything already saved on this device is kept.'
  );
  const parts: HTMLElement[] = [mark, title, guidance];
  if (development) {
    parts.push(
      element(
        document,
        'code',
        'startup-shell-detail',
        startupErrorDetail(args.error)
      )
    );
  }
  parts.push(
    element(
      document,
      'code',
      'startup-shell-detail',
      `Reference: ${args.reference}`
    )
  );
  return parts;
}

function startupReloadButton(
  document: Document,
  reload: () => void
): HTMLButtonElement {
  const button = element(document, 'button', 'startup-shell-reload', 'Reload');
  button.type = 'button';
  button.addEventListener('click', reload);
  return button;
}

export function showBrowserStartupFailure(args: StartupFailureArgs): void {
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
  shell.replaceChildren(
    ...startupFailureParts(args),
    startupReloadButton(args.document, args.reload)
  );
}
