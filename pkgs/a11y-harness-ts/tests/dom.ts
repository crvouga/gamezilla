import { Window } from 'happy-dom';

export function page(html = ''): Document {
  const window = new Window();
  const document = window.document as unknown as Document;
  document.body.innerHTML = html;
  return document;
}

export function byId(document: Document, id: string): Element {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`no #${id}`);
  return element;
}
