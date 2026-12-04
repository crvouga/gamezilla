// @io-wall-ok filesystem
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrandImageArtifact } from './brand-image-artifacts';
import {
  isBoolean,
  isSafeInteger,
  isString,
  objectOf,
  optional,
  parseChecked,
} from './checked-shape';

const directory = join(import.meta.dirname, '../brand/web-image-artifacts');

const brandImageArtifactShape = objectOf({
  path: isString,
  width: isSafeInteger,
  height: isSafeInteger,
  splash: isBoolean,
  backgroundOnly: optional(isBoolean),
  transparent: optional(isBoolean),
});

export const BRAND_IMAGE_ARTIFACTS: readonly BrandImageArtifact[] = readdirSync(
  directory
)
  .filter((name) => name.endsWith('.json'))
  .sort()
  .map((name) =>
    parseChecked(
      brandImageArtifactShape,
      readFileSync(join(directory, name), 'utf8'),
      `brand image artifact ${name}`
    )
  );
