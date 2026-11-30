import type { EmailLinkDelivery, EmailLinkMail } from './email-link-delivery';
import { normalizeEmailAddress } from './email-link-delivery';

export type EmailInboxEmulator = {
  readonly delivery: EmailLinkDelivery;
  latest(email: string): EmailLinkMail | null;
  all(): readonly EmailLinkMail[];
};

export function createEmailInboxEmulator(options?: {
  readonly accepts?: (email: string) => boolean;
}): EmailInboxEmulator {
  const mails: EmailLinkMail[] = [];
  const accepts = options?.accepts ?? (() => true);
  return {
    delivery: {
      accepts,
      deliver: async (mail) => {
        mails.push(mail);
      },
    },
    latest(email) {
      const address = normalizeEmailAddress(email);
      return mails.findLast((mail) => mail.email === address) ?? null;
    },
    all: () => [...mails],
  };
}
