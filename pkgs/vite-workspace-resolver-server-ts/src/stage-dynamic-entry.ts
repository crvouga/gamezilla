import type { Plugin } from 'vite';
import { walkDepthFirst } from './depth-first.ts';
import type { PreloadChunk } from './preload-dynamic-entry.ts';

type BundleOutput = PreloadChunk | { readonly type: 'asset' };

function staticClosure(
  bundle: Readonly<Record<string, BundleOutput>>,
  roots: readonly string[]
): string[] {
  const seen = new Set<string>();
  const found: string[] = [];
  walkDepthFirst([...roots].reverse(), (name) => {
    const chunk = bundle[name];
    if (seen.has(name) || chunk?.type !== 'chunk') return [];
    seen.add(name);
    found.push(name);
    return [...chunk.imports].reverse();
  });
  return found;
}

function dependenciesFirst(
  bundle: Readonly<Record<string, BundleOutput>>,
  chunks: readonly string[]
): string[] {
  const waiting = new Set(chunks);
  const ordered: string[] = [];
  const place = (name: string): void => {
    const chunk = bundle[name];
    if (!waiting.delete(name) || chunk?.type !== 'chunk') return;
    for (const dependency of chunk.imports) place(dependency);
    ordered.push(name);
  };
  for (const name of chunks) place(name);
  return ordered;
}

/**
 * The chunks a dynamic entry evaluates before its own module, dependencies
 * first. Chunks the document entry already evaluated are left out.
 */
export function dynamicEntryStages(args: {
  readonly bundle: Readonly<Record<string, BundleOutput>>;
  readonly entry: string;
}): string[] {
  const chunks = Object.entries(args.bundle).flatMap(([name, output]) =>
    output.type === 'chunk' ? [{ name, output }] : []
  );
  const root = chunks.find(
    ({ output }) =>
      output.isDynamicEntry &&
      output.facadeModuleId?.endsWith(args.entry) === true
  );
  if (root === undefined) return [];
  const evaluated = new Set(
    staticClosure(
      args.bundle,
      chunks.filter(({ output }) => output.isEntry).map(({ name }) => name)
    )
  );
  evaluated.add(root.name);
  return dependenciesFirst(
    args.bundle,
    staticClosure(args.bundle, [root.name])
  ).filter((name) => !evaluated.has(name));
}

/**
 * Name the chunks of a dynamic entry in the document, so the startup code can
 * evaluate them one task at a time instead of all in one frame.
 */
export function stageDynamicEntry(entry: string): Plugin {
  let base = '/';
  return {
    name: 'stage-dynamic-entry',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        if (ctx.bundle === undefined) return [];
        const stages = dynamicEntryStages({ bundle: ctx.bundle, entry });
        if (stages.length === 0) return [];
        return [
          {
            tag: 'meta',
            attrs: {
              name: 'opening-stages',
              content: stages.map((file) => `${base}${file}`).join(' '),
            },
            injectTo: 'head',
          },
        ];
      },
    },
  };
}
