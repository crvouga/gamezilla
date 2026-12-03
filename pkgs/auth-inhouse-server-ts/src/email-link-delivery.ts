export type EmailLinkMail = {
  readonly email: string;
  readonly link: string;
  readonly token: string;
  readonly expiresAt: number;
};

export type EmailLinkDelivery = {
  readonly accepts: (email: string) => boolean;
  readonly deliver: (mail: EmailLinkMail) => Promise<void>;
};

const ADDRESS_MAX_LENGTH = 254;
const ADDRESS_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmailAddress(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (email.length > ADDRESS_MAX_LENGTH || !ADDRESS_SHAPE.test(email)) {
    return null;
  }
  return email;
}
