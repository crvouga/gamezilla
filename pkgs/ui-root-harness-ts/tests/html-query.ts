import { mustQuery } from './render';

export function mustQueryHtml(selector: string): HTMLElement {
  const element = mustQuery(selector);
  if (!(element instanceof HTMLElement))
    throw new Error(`No HTML element matches ${selector}`);
  return element;
}
