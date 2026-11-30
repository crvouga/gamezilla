import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';

export type PrivacyAccount = { readonly accountId: string };
const namespace = createMessageNamespace('profile', 'privacy');
const isAccount = (value: unknown): value is PrivacyAccount =>
  isPlainRecord(value) &&
  typeof value['accountId'] === 'string' &&
  value['accountId'].length > 0;

export const prepareExport = namespace('prepare-export', isAccount);
export const eraseAccount = namespace('erase-account', isAccount);
export const withdrawAccount = namespace('withdraw-account', isAccount);
export const expireExport = namespace('expire-export', isAccount);

export type PrivacyRequestDue = PrivacyAccount & {
  /** Which promise falls due: an account's erasure, or its data copy. */
  readonly request: 'deletion' | 'export';
  /** The promised time; it also names the request it was promised for. */
  readonly deadlineAtMs: number;
};

/** A privacy request's promised time has come: was it kept? */
export const privacyRequestDue = namespace(
  'request-due',
  (value): value is PrivacyRequestDue => {
    if (!isAccount(value)) return false;
    const due: Readonly<Record<string, unknown>> = value;
    return (
      (due['request'] === 'deletion' || due['request'] === 'export') &&
      typeof due['deadlineAtMs'] === 'number'
    );
  }
);
