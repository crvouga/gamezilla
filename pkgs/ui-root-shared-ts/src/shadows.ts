/**
 * Render layered elevations from Design Tokens shadow composites. A layer
 * marked `"$lip": true` is a key's molded lower wall: its color comes from
 * the variant through `--ui-lip`, defaulting to the token's own color, so
 * every key variant shares one `--ui-elev-button` recipe.
 */

import tokens from './design-tokens.json' with { type: 'json' };
import { aliasPath, isTokenTree, readGroup } from './design-tokens.ts';

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
}

function px(value: unknown): string {
  if (isTokenTree(value) && typeof value['value'] === 'number') {
    return `${value['value']}px`;
  }
  throw new Error(`expected a px quantity, got ${JSON.stringify(value)}`);
}

function readShadow(value: unknown): string {
  if (!isTokenTree(value)) {
    throw new Error(`expected a shadow, got ${JSON.stringify(value)}`);
  }
  const role = aliasPath(value['color'])?.split('.').at(-1);
  if (role === undefined) throw new Error('a shadow color must be an alias');
  const geometry = ['offsetX', 'offsetY', 'blur', 'spread']
    .map((key) => px(value[key]))
    .join(' ');
  const color = `var(--ui-color-${kebab(role)})`;
  const paint = value['$lip'] === true ? `var(--ui-lip, ${color})` : color;
  return `${value['inset'] === true ? 'inset ' : ''}${geometry} ${paint}`;
}

/** Read composite elevations when generating stylesheets or opening documents. */
export function renderElevations() {
  return readGroup(tokens, tokens.shadow, (layers) =>
    (Array.isArray(layers) ? layers : [layers]).map(readShadow).join(', ')
  );
}
