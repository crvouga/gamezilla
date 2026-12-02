import type {
  I18n,
  MessageDescriptor,
  MessageId,
  MessageOptions,
} from '@lingui/core';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  type Component,
  createComponent,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  type ParentProps,
  Show,
  useContext,
} from 'solid-js';

export type I18nContext = {
  i18n: Accessor<I18n>;
  _: I18n['_'];
};

export type I18nProviderProps = ParentProps<{ i18n: I18n }>;

export type TransProps = {
  id: string;
  message?: string;
  values?: Record<string, unknown>;
  components?: Record<string, Component<{ children?: JSX.Element }>>;
  formats?: MessageOptions['formats'];
  comment?: string;
};

type TranslateValues = Parameters<I18n['_']>[1];

export const LinguiContext = createContext<I18nContext>();

export function useLingui(): I18nContext {
  return useContext(LinguiContext);
}

/**
 * Provides `props.i18n` to the subtree and re-renders every translation when
 * it reports a change. Renders nothing until a locale is active.
 */
export function I18nProvider(props: I18nProviderProps): JSX.Element {
  const [changes, setChanges] = createSignal(0);
  let renderedLocale: string | undefined;
  const i18n = createMemo(
    () => {
      changes();
      renderedLocale = props.i18n.locale;
      return props.i18n;
    },
    { equals: false }
  );
  createEffect(
    () => props.i18n,
    (instance) => {
      const unsubscribe = instance.on('change', () => {
        setChanges((count) => count + 1);
      });
      if (instance.locale !== renderedLocale) setChanges((count) => count + 1);
      return unsubscribe;
    }
  );
  const translate = (
    descriptorOrId: MessageDescriptor | MessageId,
    values?: TranslateValues,
    options?: MessageOptions
  ): string =>
    typeof descriptorOrId === 'string'
      ? i18n()._(descriptorOrId, values, options)
      : i18n()._(descriptorOrId);
  const context: I18nContext = { i18n, _: translate };
  return (
    <Show when={i18n().locale}>
      <LinguiContext value={context}>{props.children}</LinguiContext>
    </Show>
  );
}

const TAG =
  /<([a-zA-Z0-9_](?:[\w.-]*\w)?)>([\s\S]*?)<\/\1>|<([a-zA-Z0-9_](?:[\w.-]*\w)?)\/>/;

type Components = NonNullable<TransProps['components']>;

/**
 * A message split on its tags. Element nodes keep their inner text parsed as
 * `children`, which is undefined when the inner text is empty.
 */
type ParsedNode =
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'element';
      readonly name: string;
      readonly children: ParsedNode[] | undefined;
    };

/** A piece of source text still to be parsed; its nodes are filled in place. */
type ParseUnit = {
  readonly source: string;
  readonly nodes: ParsedNode[];
  readonly nested: ParseUnit[];
};

/**
 * Visits every node reachable from `roots` with an explicit stack. `expand`
 * supplies the nodes a visited node reaches next; the walk fails loudly rather
 * than run past `limit` visits.
 */
function walkBounded<Node>(
  roots: readonly Node[],
  expand: (node: Node) => readonly Node[],
  visit: (node: Node) => void,
  limit: number
): void {
  const pending = [...roots];
  for (let step = 0; step < limit; step += 1) {
    const node = pending.pop();
    if (node === undefined) return;
    visit(node);
    pending.push(...expand(node));
  }
  if (pending.length > 0)
    throw new RangeError(`message walk exceeds ${limit} steps`);
}

function textNode(text: string | undefined): ParsedNode {
  return { kind: 'text', text: text ?? '' };
}

function elementNode(
  name: string,
  inner: string | undefined,
  nested: ParseUnit[]
): ParsedNode {
  if (!inner) return { kind: 'element', name, children: undefined };
  const children: ParsedNode[] = [];
  nested.push({ source: inner, nodes: children, nested: [] });
  return { kind: 'element', name, children };
}

function parseUnit(unit: ParseUnit): void {
  const [head, ...rest] = unit.source.split(TAG);
  unit.nodes.push(textNode(head));
  for (let index = 0; index < rest.length; index += 4) {
    const [paired, inner, selfClosing, after] = rest.slice(index, index + 4);
    const name = paired ?? selfClosing;
    if (name !== undefined)
      unit.nodes.push(elementNode(name, inner, unit.nested));
    unit.nodes.push(textNode(after));
  }
}

/**
 * Every match consumes at least four source characters and matches never
 * overlap, so a message of `length` characters holds at most `length` parsed
 * units and nodes; the walks are bounded by that.
 */
function parseMessage(source: string): ParsedNode[] {
  const root: ParseUnit = { source, nodes: [], nested: [] };
  walkBounded([root], (unit) => unit.nested, parseUnit, source.length + 1);
  return root.nodes;
}

function childNodes(node: ParsedNode): readonly ParsedNode[] {
  return node.kind === 'element' ? (node.children ?? []) : [];
}

/** Nodes in post-order, left to right: children before their element. */
function postOrder(roots: readonly ParsedNode[], limit: number): ParsedNode[] {
  const visited: ParsedNode[] = [];
  walkBounded(
    roots,
    childNodes,
    (node) => {
      visited.push(node);
    },
    limit
  );
  return visited.reverse();
}

function collapse(tree: JSX.Element[]): JSX.Element {
  return tree.length === 1 ? tree[0] : tree;
}

function renderList(
  nodes: readonly ParsedNode[],
  rendered: Map<ParsedNode, JSX.Element[]>
): JSX.Element[] {
  return nodes.flatMap((node) => {
    const parts = rendered.get(node);
    if (parts === undefined) {
      throw new Error('expected a rendered message node to be present');
    }
    return parts;
  });
}

function renderNode(
  node: ParsedNode,
  components: Components,
  rendered: Map<ParsedNode, JSX.Element[]>
): JSX.Element[] {
  if (node.kind === 'text') return node.text ? [node.text] : [];
  const children =
    node.children === undefined
      ? undefined
      : collapse(renderList(node.children, rendered));
  const element = components[node.name];
  if (element) return [createComponent(element, { children })];
  return children === undefined ? [] : [children];
}

function formatElements(value: string, components: Components): JSX.Element {
  if (!TAG.test(value)) return value;
  const top = parseMessage(value);
  const rendered = new Map<ParsedNode, JSX.Element[]>();
  for (const node of postOrder(top, value.length + 1)) {
    rendered.set(node, renderNode(node, components, rendered));
  }
  return collapse(renderList(top, rendered));
}

/** The lowest index at or above the component count that no component uses. */
function nextFreeIndex(components: Components): number {
  const start = Object.keys(components).length;
  for (let offset = 0; offset <= start; offset += 1) {
    const candidate = start + offset;
    if (!(candidate in components)) return candidate;
  }
  throw new RangeError('no free component index for an interpolated value');
}

function interpolation(message: Pick<TransProps, 'values' | 'components'>): {
  values: Record<string, unknown> | undefined;
  components: Components;
} {
  const components: Components = { ...message.components };
  if (!message.values) return { values: undefined, components };
  const values: Record<string, unknown> = { ...message.values };
  for (const [key, value] of Object.entries(message.values)) {
    if (typeof value === 'string' || typeof value === 'number') continue;
    if (value == null || typeof value === 'boolean') {
      values[key] = '';
      continue;
    }
    const index = nextFreeIndex(components);
    components[index] = () => value;
    values[key] = `<${index}/>`;
  }
  return { values, components };
}

export function Trans(props: TransProps): JSX.Element {
  const lingui = useLingui();
  const translation = createMemo(() => {
    const { values, components } = interpolation(props);
    const options: MessageOptions = {};
    if (props.message !== undefined) options.message = props.message;
    if (props.formats !== undefined) options.formats = props.formats;
    const text = lingui.i18n()._(props.id, values, options);
    return text ? formatElements(text, components) : null;
  });
  return <>{translation()}</>;
}
