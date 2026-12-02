// Shape guards and manifest types read from package and config JSON.
export type PackageManifest = {
  name?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  engines?: Record<string, string>;
  packageManager?: string;
  catalog?: Record<string, string>;
  specDomains?: readonly string[];
  category?: string;
  language?: string;
  wallModules?: Record<string, string>;
  externalDeclarations?: Record<
    string,
    { reads: readonly string[]; reason: string }
  >;
};

export type SolidScope = {
  readonly dirs: readonly string[];
  readonly files: readonly string[];
  readonly reactivityDirs?: readonly string[];
  readonly noDestructureDirs?: readonly string[];
};

export type BiomeFile = {
  readonly files?: { readonly includes?: readonly string[] };
  readonly [key: string]: unknown;
};

export type MiseFile = {
  readonly tools?: Record<string, unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every(isString);
}

function isOptional(
  value: unknown,
  check: (value: unknown) => boolean
): boolean {
  return value === undefined || check(value);
}

function isExternalDeclaration(value: unknown): boolean {
  return (
    isRecord(value) &&
    isStringArray(value['reads']) &&
    isString(value['reason'])
  );
}

function isExternalDeclarations(value: unknown): boolean {
  return isRecord(value) && Object.values(value).every(isExternalDeclaration);
}

function hasPackageIdentity(value: Record<string, unknown>): boolean {
  return (
    isOptional(value['name'], isString) &&
    isOptional(value['category'], isString) &&
    isOptional(value['language'], isString) &&
    isOptional(value['packageManager'], isString)
  );
}

function hasPackageDependencies(value: Record<string, unknown>): boolean {
  return (
    isOptional(value['scripts'], isStringRecord) &&
    isOptional(value['dependencies'], isStringRecord) &&
    isOptional(value['devDependencies'], isStringRecord) &&
    isOptional(value['optionalDependencies'], isStringRecord) &&
    isOptional(value['engines'], isStringRecord) &&
    isOptional(value['catalog'], isStringRecord)
  );
}

function hasPackageDeclarations(value: Record<string, unknown>): boolean {
  return (
    isOptional(value['specDomains'], isStringArray) &&
    isOptional(value['wallModules'], isStringRecord) &&
    isOptional(value['externalDeclarations'], isExternalDeclarations)
  );
}

export function isPackageManifest(value: unknown): value is PackageManifest {
  return (
    isRecord(value) &&
    hasPackageIdentity(value) &&
    hasPackageDependencies(value) &&
    hasPackageDeclarations(value)
  );
}

export function isSolidScope(value: unknown): value is SolidScope {
  return (
    isRecord(value) &&
    isStringArray(value['dirs']) &&
    isStringArray(value['files']) &&
    isOptional(value['reactivityDirs'], isStringArray) &&
    isOptional(value['noDestructureDirs'], isStringArray)
  );
}

export function isBiomeFile(value: unknown): value is BiomeFile {
  return (
    isRecord(value) &&
    isOptional(
      value['files'],
      (files) => isRecord(files) && isOptional(files['includes'], isStringArray)
    )
  );
}

export function isMiseFile(value: unknown): value is MiseFile {
  return isRecord(value) && isOptional(value['tools'], isRecord);
}

export function schemaOf(value: unknown): string {
  return isRecord(value) && isString(value['$schema']) ? value['$schema'] : '';
}
