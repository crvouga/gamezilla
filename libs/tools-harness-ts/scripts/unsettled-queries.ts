const QUERY_CALL = /\bcreateQuery\s*[<(]/g;
const DEFINITION_FILE = /(^|\/)create-query\.ts$/;
const NOT_PRODUCT_SOURCE =
  /(^|\/)(tests|stories)\/|\.(test|stories|example)\.tsx?$/;

function beforeCall(text: string, index: number): string {
  const start = text.lastIndexOf('\n', index - 1);
  const window = text.slice(Math.max(0, start - 200), index);
  return window;
}

function bindingOf(window: string): string | null {
  const declaration = window.match(/\b(?:const|let)\s+([^=;]+?)=\s*[^=;]*$/);
  return declaration?.[1] ?? null;
}

const DEFINITION_CALL = /^createQuery\s*\(\s*[A-Za-z_$][\w$.]*\s*,/;

function readsLoading(text: string, binding: string | null): boolean {
  if (binding === null) return false;
  if (/\bisLoading\b/.test(binding)) return true;
  const name = binding.trim();
  if (!/^\w+$/.test(name)) return false;
  return new RegExp(`\\b${name}\\.isLoading\\b`).test(text);
}

export function unsettledQueryViolations(
  files: readonly { readonly path: string; readonly text: string }[]
): readonly string[] {
  const out: string[] = [];
  for (const file of files) {
    if (DEFINITION_FILE.test(file.path) || NOT_PRODUCT_SOURCE.test(file.path))
      continue;
    for (const call of file.text.matchAll(QUERY_CALL)) {
      if (DEFINITION_CALL.test(file.text.slice(call.index))) continue;
      const binding = bindingOf(beforeCall(file.text, call.index));
      if (readsLoading(file.text, binding)) continue;
      const line = file.text.slice(0, call.index).split('\n').length;
      out.push(
        `${file.path}:${line}: createQuery result read without isLoading — rows are empty until the local database answers, so a screen would draw its empty or default state for a frame. Read isLoading and report loading (or hold the effect) until it is false`
      );
    }
  }
  return out;
}
