import { transform } from 'lightningcss';

const CLASS_NAME_PATTERN = [
  'harness',
  '[name]',
  '[content-hash]',
  '[local]',
].join('-');

export function compileCssModule(filename: string, source: string) {
  const result = transform({
    filename,
    code: Buffer.from(source),
    cssModules: { pattern: CLASS_NAME_PATTERN },
  });
  const classes: Record<string, string> = {};
  for (const [name, value] of Object.entries(result.exports ?? {})) {
    const composed = value.composes.map((reference) => {
      if (reference.type === 'dependency')
        throw new Error(
          `Cross-file CSS composition is unsupported: ${filename}`
        );
      return reference.name;
    });
    classes[name] = [value.name, ...composed].join(' ');
  }
  return { css: result.code.toString(), classes };
}
