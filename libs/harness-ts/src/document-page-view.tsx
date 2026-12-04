import { present } from '@pkgs/assert-root-shared-ts/present';
import type { JSX } from '@solidjs/web';
import { onSettled } from 'solid-js';

import type { FormFields } from './browser';
import {
  documentCss,
  HARNESS_BROWSER_PAGE_CLASS,
  scopePageCss,
} from './document-css';

export type DocumentPageProps = {
  readonly url: string;
  readonly html: string;
  readonly navigate: (url: string) => void;
  readonly post: (action: string, fields: FormFields) => void;
};

function bodyNodes(html: string, into: Document): Node[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const node of doc.querySelectorAll('script, style, noscript')) {
    node.remove();
  }
  return [...doc.body.childNodes].map((node) => into.importNode(node, true));
}

type Submitter = HTMLButtonElement | HTMLInputElement;

function isSubmitter(node: EventTarget): node is Submitter {
  if (node instanceof HTMLButtonElement) {
    return (node.getAttribute('type') ?? 'submit').toLowerCase() === 'submit';
  }
  return (
    node instanceof HTMLInputElement &&
    (node.type === 'submit' || node.type === 'image')
  );
}

function formOf(button: Submitter, root: HTMLElement): HTMLFormElement | null {
  const named = button.getAttribute('form');
  if (named !== null) {
    const found = root.querySelector(`form#${CSS.escape(named)}`);
    return found instanceof HTMLFormElement ? found : null;
  }
  return button.closest('form');
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isControl(node: Element): node is Control {
  return (
    node instanceof HTMLInputElement ||
    node instanceof HTMLSelectElement ||
    node instanceof HTMLTextAreaElement
  );
}

const NON_SUBMITTABLE_INPUT_TYPES: readonly string[] = [
  'submit',
  'image',
  'button',
  'reset',
  'file',
];

function isToggleType(type: string): boolean {
  return type === 'checkbox' || type === 'radio';
}

function inputEntry(
  control: HTMLInputElement,
  name: string
): readonly [string, string] | null {
  const type = control.type;
  if (NON_SUBMITTABLE_INPUT_TYPES.includes(type)) return null;
  if (!isToggleType(type)) return [name, control.value];
  if (!control.checked) return null;
  return control.getAttribute('value') === null
    ? [name, 'on']
    : [name, control.value];
}

function entryOf(control: Control): readonly [string, string] | null {
  const name = control.getAttribute('name');
  if (name === null || name === '' || control.disabled) return null;
  if (control instanceof HTMLInputElement) return inputEntry(control, name);
  return [name, control.value];
}

function formFields(
  form: HTMLFormElement,
  submitter: Submitter,
  root: HTMLElement
): [string, string][] {
  const fields: [string, string][] = [];
  const id = form.getAttribute('id');
  const owned = [
    ...form.querySelectorAll('input, select, textarea, button'),
    ...(id === null
      ? []
      : root.querySelectorAll(
          `[form="${CSS.escape(id)}"]:is(input, select, textarea, button)`
        )),
  ];
  for (const node of owned) {
    if (node === submitter) {
      const name = submitter.getAttribute('name');
      if (name !== null && name !== '') fields.push([name, submitter.value]);
      continue;
    }
    if (!isControl(node)) continue;
    const entry = entryOf(node);
    if (entry !== null) fields.push([entry[0], entry[1]]);
  }
  return fields;
}

export function DocumentPage(props: DocumentPageProps): JSX.Element {
  let host: HTMLDivElement | undefined;
  const hostOf = (): HTMLDivElement => present(host, 'document page host');

  const submit = (form: HTMLFormElement, submitter: Submitter): void => {
    const target = new URL(
      submitter.getAttribute('formaction') ?? form.getAttribute('action') ?? '',
      props.url
    );
    const method = (
      submitter.getAttribute('formmethod') ??
      form.getAttribute('method') ??
      'get'
    ).toLowerCase();
    const fields = formFields(form, submitter, hostOf());
    if (method === 'post') {
      props.post(target.href, fields);
      return;
    }
    target.search = new URLSearchParams(fields).toString();
    props.navigate(target.href);
  };

  const onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0) return;
    const button = event.composedPath().find(isSubmitter);
    if (button === undefined || button.disabled) return;
    const form = formOf(button, hostOf());
    if (form === null) return;
    event.preventDefault();
    submit(form, button);
  };

  onSettled(() => {
    const element = hostOf();
    const doc = element.ownerDocument;
    const nodes = bodyNodes(props.html, doc);
    const css = scopePageCss(documentCss(props.html));
    if (css !== '') {
      const style = doc.createElement('style');
      style.textContent = css;
      nodes.unshift(style);
    }
    element.replaceChildren(...nodes);
    element.addEventListener('click', onClick);
    return () => element.removeEventListener('click', onClick);
  });

  return <div class={`${HARNESS_BROWSER_PAGE_CLASS} min-h-full`} ref={host} />;
}
