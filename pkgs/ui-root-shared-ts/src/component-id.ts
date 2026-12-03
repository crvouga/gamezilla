// @io-wall-ok build
export type ComponentDataSet = Record<string, string>;

export type ComponentDataAttrs = Record<`data-${string}`, string>;

const env = import.meta.env as { DEV?: boolean; VITE_TEST_HOOKS?: string };

export const COMPONENT_IDS_ENABLED: boolean =
  env.DEV === true || env.VITE_TEST_HOOKS === '1';

export function componentId(name: string): string | undefined {
  return COMPONENT_IDS_ENABLED ? name : undefined;
}

export function componentDataAttrs(
  name: string,
  incoming: ComponentDataSet | undefined
): ComponentDataAttrs {
  if (!COMPONENT_IDS_ENABLED) return dataAttrs(incoming);
  return { 'data-component': name, ...dataAttrs(incoming) };
}

export function dataAttrs(
  incoming: ComponentDataSet | undefined
): ComponentDataAttrs {
  if (incoming === undefined) return {};
  const out: ComponentDataAttrs = {};
  for (const [key, value] of Object.entries(incoming)) {
    out[`data-${key}`] = value;
  }
  return out;
}
