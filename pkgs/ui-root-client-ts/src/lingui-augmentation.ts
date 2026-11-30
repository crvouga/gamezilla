import type { MessageDescriptor } from '@lingui/core';
import type {} from '@lingui/core/macro';
import type { LocalizedString } from '@pkgs/i18n-shared-ts/localized-string';

declare module '@lingui/core/macro' {
  export function t(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): LocalizedString;
  export function t(descriptor: MessageDescriptor): LocalizedString;
}
