export type StabilitySource = {
  readonly path: string;
  readonly text: string;
};

const SWAPPING_FONT_DISPLAY =
  /font-display\s*:\s*(?:swap|auto|fallback|block)/i;

const LAYOUT_TRANSITION =
  /transition(?:-property)?\s*:[^;{}]*(?<![-\w])(?:all|(?:min-|max-)?(?:height|width)|top|left|right|bottom|inset|margin[\w-]*|padding[\w-]*)(?![-\w])/i;

function fontViolations(file: StabilitySource): readonly string[] {
  return file.text
    .split('\n')
    .flatMap((line, index) =>
      SWAPPING_FONT_DISPLAY.test(line)
        ? [
            `${file.path}:${index + 1}: a font that swaps in after first paint reflows the text it carries — use \`font-display: optional\`, which never swaps`,
          ]
        : []
    );
}

function transitionViolations(file: StabilitySource): readonly string[] {
  return file.text
    .split('\n')
    .flatMap((line, index) =>
      LAYOUT_TRANSITION.test(line)
        ? [
            `${file.path}:${index + 1}: animating size or position moves everything after it on every frame — animate transform or opacity`,
          ]
        : []
    );
}

export function styleViolations(file: StabilitySource): readonly string[] {
  return [...fontViolations(file), ...transitionViolations(file)];
}
