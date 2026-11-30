declare const localizedStringBrand: unique symbol;

export type LocalizedString = string & {
  readonly [localizedStringBrand]: typeof localizedStringBrand;
};

export function asLocalized(s: string): LocalizedString {
  return s as LocalizedString;
}
