export const ATOM_PREFIX = 'atom_';

export function alloyAtomId(id: string): string {
  let out = ATOM_PREFIX;
  for (const char of id) {
    if (/^[A-Za-z0-9]$/.test(char)) out += char;
    else if (char === '_') out += '__';
    else out += `_${(char.codePointAt(0) ?? 0).toString(16)}_`;
  }
  return out;
}
