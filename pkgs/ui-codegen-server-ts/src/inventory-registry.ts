import { posix } from 'node:path';
import ts from 'typescript';
import type { RegistryEntry } from './inventory-types';
import { walkSyntax } from './inventory-walk';

export function localModule(specifier: string, file = ''): string | null {
  if (specifier.startsWith('.') && file.startsWith('pkgs/')) {
    const resolved = posix.normalize(
      posix.join(posix.dirname(file), specifier)
    );
    const match = /^pkgs\/([^/]+-client-ts)\/src\/(.+)$/.exec(resolved);
    if (match) {
      return clientModule(groupOf(match, 1), sourceModule(groupOf(match, 2)));
    }
  }
  const prefix = '@pkgs/ui-root-client-ts/';
  if (specifier.startsWith(prefix)) return specifier.slice(prefix.length);
  const relative = /^\.\.\/\.\.\/([^/]+-client-ts)\/src\/(.+)$/.exec(specifier);
  if (relative) {
    return clientModule(groupOf(relative, 1), groupOf(relative, 2));
  }
  return /^@pkgs\/[^/]+-client-ts\//.test(specifier) ? specifier : null;
}

function groupOf(match: RegExpExecArray, index: number): string {
  const group = match[index];
  if (group === undefined) {
    throw new Error(`expected regex group ${String(index)} to be present`);
  }
  return group;
}

function sourceModule(srcPath: string): string {
  const segments = srcPath.split('/');
  const module =
    segments.at(-1) === 'index' ? segments.at(-2) : segments.at(-1);
  if (module === undefined) {
    throw new Error(`expected a module name in ${srcPath}`);
  }
  return module;
}

function clientModule(pkg: string, module: string): string {
  return pkg === 'ui-root-client-ts' ? module : `@pkgs/${pkg}/${module}`;
}

function importedNames(
  statement: ts.ImportDeclaration,
  file: string
): [string, string][] {
  if (!ts.isStringLiteral(statement.moduleSpecifier)) return [];
  const module = localModule(statement.moduleSpecifier.text, file);
  const clause = statement.importClause;
  if (!module || !clause || clause.isTypeOnly) return [];
  const bindings = clause.namedBindings;
  if (!bindings || !ts.isNamedImports(bindings)) return [];
  return bindings.elements
    .filter((element) => !element.isTypeOnly)
    .map((element): [string, string] => [element.name.text, module]);
}

export function localImports(source: ts.SourceFile): Map<string, string> {
  const out = new Map<string, string>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    for (const [name, module] of importedNames(statement, source.fileName)) {
      out.set(name, module);
    }
  }
  return out;
}

export function exampleModules(text: string): string[] {
  return [
    ...new Set(
      localImports(
        ts.createSourceFile(
          'story.tsx',
          text,
          ts.ScriptTarget.Latest,
          true,
          ts.ScriptKind.TSX
        )
      ).values()
    ),
  ].sort();
}

function propertyInitializers(
  source: ts.SourceFile,
  name: string
): ts.Expression[] {
  const out: ts.Expression[] = [];
  walkSyntax(source, (node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText(source) === name) {
      out.push(node.initializer);
    }
  });
  return out;
}

function titleOf(source: ts.SourceFile): string | null {
  const literal = propertyInitializers(source, 'title').find(
    ts.isStringLiteral
  );
  return literal?.text ?? null;
}

function primaryComponent(source: ts.SourceFile): string | null {
  const identifier = propertyInitializers(source, 'component').find(
    ts.isIdentifier
  );
  return identifier?.text ?? null;
}

export function readRegistry(
  stories: readonly { name: string; text: string }[]
): RegistryEntry[] {
  return [...stories]
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map((story, index) => {
      const source = ts.createSourceFile(
        story.name,
        story.text,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX
      );
      const title = titleOf(source);
      if (!title)
        throw new Error(`${story.name}: CSF metadata needs a literal title`);
      const modules = exampleModules(story.text);
      return {
        order: index + 1,
        id: story.name.replace('.stories.tsx', ''),
        title: title.split('/').at(-1) ?? title,
        category: title.split('/').slice(0, -1).join('/'),
        exampleModule: story.name,
        modules,
        primaryModule:
          localImports(source).get(primaryComponent(source) ?? '') ?? null,
      };
    });
}
