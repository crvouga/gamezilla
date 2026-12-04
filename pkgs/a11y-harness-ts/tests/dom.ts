import { present } from '@pkgs/assert-root-shared-ts/present';
import { Window } from 'happy-dom';

const DOCUMENT_NODE = 9;

function hasDocumentShape(value: object): boolean {
  return (
    'nodeType' in value &&
    value.nodeType === DOCUMENT_NODE &&
    'body' in value &&
    typeof value.body === 'object' &&
    value.body !== null
  );
}

function hasDocumentMethods(value: object): boolean {
  return (
    'getElementById' in value &&
    typeof value.getElementById === 'function' &&
    'createElement' in value &&
    typeof value.createElement === 'function'
  );
}

function isDocument(value: unknown): value is Document {
  return (
    typeof value === 'object' &&
    value !== null &&
    hasDocumentShape(value) &&
    hasDocumentMethods(value)
  );
}

export function page(html = ''): Document {
  const window = new Window();
  const document: unknown = window.document;
  if (!isDocument(document)) {
    throw new Error('happy-dom did not produce a document');
  }
  document.body.innerHTML = html;
  return document;
}

export function byId(document: Document, id: string): Element {
  return present(document.getElementById(id), `#${id}`);
}
