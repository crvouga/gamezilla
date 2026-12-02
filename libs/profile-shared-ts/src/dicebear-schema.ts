import { schema as coreSchema } from '@dicebear/core';
import type { AvatarStyle } from './dicebear-styles';

type ScalarSchemaFields = {
  type?: string;
  minimum?: number;
  maximum?: number;
  enum?: unknown[];
  pattern?: string;
};

type JsonSchemaProp = ScalarSchemaFields & {
  default?: unknown;
  items?: ScalarSchemaFields;
};

export type SchemaField =
  | {
      kind: 'enum';
      key: string;
      values: string[];
      default: string[];
    }
  | {
      kind: 'color';
      key: string;
      default: string[];
    }
  | {
      kind: 'probability';
      key: string;
      min: number;
      max: number;
      default: number;
    }
  | {
      kind: 'integer';
      key: string;
      min: number;
      max: number;
      default: number;
    }
  | {
      kind: 'integerArray';
      key: string;
      itemMin: number;
      itemMax: number;
      default: number[];
    }
  | {
      kind: 'boolean';
      key: string;
      default: boolean;
    };

const CORE_BACKGROUND_KEYS = new Set([
  'backgroundType',
  'backgroundColor',
  'backgroundRotation',
]);

const CORE_TRANSFORM_KEYS = new Set([
  'flip',
  'rotate',
  'scale',
  'radius',
  'translateX',
  'translateY',
  'clip',
  'randomizeIds',
]);

const SKIP_KEYS = new Set(['seed', 'size']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

function isOptional(
  value: unknown,
  check: (value: unknown) => boolean
): boolean {
  return value === undefined || check(value);
}

function arrayOfOrNull<Item>(
  value: unknown,
  isItem: (item: unknown) => item is Item
): Item[] | null {
  if (!Array.isArray(value)) return null;
  const items: Item[] = [];
  for (const item of value) {
    if (!isItem(item)) return null;
    items.push(item);
  }
  return items;
}

function hasScalarSchemaFields(value: Record<string, unknown>): boolean {
  return (
    isOptional(value['type'], isString) &&
    isOptional(value['minimum'], isNumber) &&
    isOptional(value['maximum'], isNumber) &&
    isOptional(value['pattern'], isString) &&
    isOptional(value['enum'], Array.isArray)
  );
}

function isSchemaProp(value: unknown): value is JsonSchemaProp {
  if (!isRecord(value) || !hasScalarSchemaFields(value)) return false;
  const items = value['items'];
  return (
    items === undefined || (isRecord(items) && hasScalarSchemaFields(items))
  );
}

function schemaPropsFrom(properties: unknown): Record<string, JsonSchemaProp> {
  if (!isRecord(properties)) return {};
  const props: Record<string, JsonSchemaProp> = {};
  for (const [key, def] of Object.entries(properties)) {
    if (isSchemaProp(def)) props[key] = def;
  }
  return props;
}

export function getMergedSchemaProperties(
  style: AvatarStyle
): Record<string, JsonSchemaProp> {
  return {
    ...schemaPropsFrom(coreSchema.properties),
    ...schemaPropsFrom(style.schema?.properties),
  };
}

function parseBooleanField(
  key: string,
  def: JsonSchemaProp
): SchemaField | null {
  if (typeof def.default !== 'boolean') return null;
  return { kind: 'boolean', key, default: def.default };
}

function parseIntegerField(key: string, def: JsonSchemaProp): SchemaField {
  const min = typeof def.minimum === 'number' ? def.minimum : 0;
  const max = typeof def.maximum === 'number' ? def.maximum : 100;
  const defaultVal = typeof def.default === 'number' ? def.default : min;
  if (key.endsWith('Probability')) {
    return { kind: 'probability', key, min, max, default: defaultVal };
  }
  return { kind: 'integer', key, min, max, default: defaultVal };
}

function parseIntegerArrayField(
  key: string,
  def: JsonSchemaProp,
  is: ScalarSchemaFields
): SchemaField {
  const itemMin = typeof is.minimum === 'number' ? is.minimum : -360;
  const itemMax = typeof is.maximum === 'number' ? is.maximum : 360;
  const defaultVal = arrayOfOrNull(def.default, isNumber) ?? [itemMin, itemMax];
  return {
    kind: 'integerArray',
    key,
    itemMin,
    itemMax,
    default: defaultVal.length >= 2 ? defaultVal : [itemMin, itemMax],
  };
}

function isHexPattern(is: ScalarSchemaFields): boolean {
  return is.pattern?.includes('a-fA-F0-9') ?? false;
}

function parseEnumOrColorField(
  key: string,
  def: JsonSchemaProp,
  is: ScalarSchemaFields
): SchemaField | null {
  const values = arrayOfOrNull(is.enum, isString);
  if (values === null) return null;
  const defaultVal = arrayOfOrNull(def.default, isString) ?? values;
  if (isHexPattern(is)) {
    return {
      kind: 'color',
      key,
      default: defaultVal.length > 0 ? defaultVal : ['000000'],
    };
  }
  return {
    kind: 'enum',
    key,
    values,
    default: defaultVal.length > 0 ? defaultVal : values,
  };
}

function parseColorStringArray(
  key: string,
  def: JsonSchemaProp,
  is: ScalarSchemaFields
): SchemaField | null {
  if (is.type !== 'string' || !isHexPattern(is)) return null;
  const defaultVal = arrayOfOrNull(def.default, isString) ?? ['000000'];
  return { kind: 'color', key, default: defaultVal };
}

function parseArrayField(key: string, def: JsonSchemaProp): SchemaField | null {
  const is = def.items;
  if (is === undefined) return null;
  if (is.type === 'integer') return parseIntegerArrayField(key, def, is);
  return (
    parseEnumOrColorField(key, def, is) ?? parseColorStringArray(key, def, is)
  );
}

const FIELD_PARSERS: Record<
  string,
  (key: string, def: JsonSchemaProp) => SchemaField | null
> = {
  boolean: parseBooleanField,
  integer: parseIntegerField,
  array: parseArrayField,
};

export function parseFieldFromDef(
  key: string,
  def: JsonSchemaProp
): SchemaField | null {
  if (SKIP_KEYS.has(key)) return null;
  const parser = def.type ? FIELD_PARSERS[def.type] : undefined;
  if (!parser) return null;
  return parser(key, def);
}

export function getFieldsForStyle(style: AvatarStyle): SchemaField[] {
  const merged = getMergedSchemaProperties(style);
  const fields: SchemaField[] = [];
  for (const [key, def] of Object.entries(merged)) {
    const f = parseFieldFromDef(key, def);
    if (f) fields.push(f);
  }
  fields.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return fields;
}

export type EditorTab =
  | 'features'
  | 'colors'
  | 'effects'
  | 'background'
  | 'transform';

export function fieldTab(field: SchemaField): EditorTab | null {
  const k = field.key;
  if (field.kind === 'probability') return 'effects';
  if (CORE_BACKGROUND_KEYS.has(k)) return 'background';
  if (field.kind === 'integerArray' && k === 'backgroundRotation') {
    return 'background';
  }
  if (CORE_TRANSFORM_KEYS.has(k)) return 'transform';
  if (field.kind === 'color') {
    if (k === 'backgroundColor') return 'background';
    return 'colors';
  }
  if (field.kind === 'enum') return 'features';
  return null;
}

export function getFieldsByTab(
  style: AvatarStyle
): Record<EditorTab, SchemaField[]> {
  const fields = getFieldsForStyle(style);
  const empty: Record<EditorTab, SchemaField[]> = {
    features: [],
    colors: [],
    effects: [],
    background: [],
    transform: [],
  };
  for (const f of fields) {
    const tab = fieldTab(f);
    if (tab) empty[tab].push(f);
  }
  return empty;
}

export function getDefaultOptionsFromSchema(
  style: AvatarStyle
): Record<string, unknown> {
  const merged = getMergedSchemaProperties(style);
  const out: Record<string, unknown> = {};
  for (const [key, def] of Object.entries(merged)) {
    if (SKIP_KEYS.has(key)) continue;
    if (def.default !== undefined) out[key] = def.default;
  }
  return out;
}
