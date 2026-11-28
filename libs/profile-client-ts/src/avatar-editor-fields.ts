import type { AvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import type { SchemaField } from '@libs/profile-shared-ts/dicebear-schema';
import { getFieldsByTab } from '@libs/profile-shared-ts/dicebear-schema';
import type {
  AvatarStyle,
  StyleKey,
} from '@libs/profile-shared-ts/dicebear-styles';
import { styleKeyOrDefault } from '@libs/profile-shared-ts/dicebear-styles';

export type AvatarEnumField = Extract<SchemaField, { kind: 'enum' }>;
export type AvatarColorField = Extract<SchemaField, { kind: 'color' }>;

/** The draft's style, or the default look when it names none we know. */
export function avatarStyleKey(draft: AvatarConfig): StyleKey {
  return styleKeyOrDefault(draft.style);
}

/**
 * The trait pickers and background color pickers a style offers; none until
 * its art has loaded.
 */
export function avatarEditorFields(style: AvatarStyle | undefined): {
  readonly featureEnums: AvatarEnumField[];
  readonly colorFields: AvatarColorField[];
} {
  if (style === undefined) return { featureEnums: [], colorFields: [] };
  const byTab = getFieldsByTab(style);
  return {
    featureEnums: byTab.features.filter(
      (f): f is AvatarEnumField => f.kind === 'enum'
    ),
    colorFields: byTab.colors.filter(
      (f): f is AvatarColorField =>
        f.kind === 'color' && f.key === 'backgroundColor'
    ),
  };
}
