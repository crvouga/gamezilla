import { msg } from '@lingui/core/macro';

export const PRIVACY_POLICY = [
  {
    heading: msg`Who is responsible`,
    paragraphs: [
      msg`Chris Vouga operates this app and is responsible for the personal data described here. This policy applies to the app and its related services. Use the contact link below for privacy questions or to exercise a right that the account controls do not cover.`,
    ],
  },
  {
    heading: msg`Information we use`,
    paragraphs: [
      msg`We use account identifiers, the name, email address and profile information supplied by your sign-in provider, the profile details you choose to share, and records of your connected sign-in methods and devices. Guests also have identifiers so their activity and saved progress work.`,
      msg`We keep the information you create while using the app, including spaces, invitations, friendships, blocks, game moves, results, ratings, puzzle progress, preferences and notifications. Other people can see the profile and activity that the app makes available to them, such as a shared game or space. Do not put private information into a public name or shared content.`,
      msg`We process subscription status, purchases, invoices and billing-provider references. Payment providers process payment details under their own privacy policies; we do not need your full payment-card number to provide the app.`,
      msg`When your device connects, our hosting and security providers process connection information such as IP addresses. We record device and app identifiers, actions, errors and diagnostic information to operate the app, prevent abuse and investigate failures. A bug report may include your description, diagnostics and attachments you choose to send.`,
    ],
  },
  {
    heading: msg`Why we use it and who receives it`,
    paragraphs: [
      msg`We use this information to provide sign-in, saved progress, shared play, social features, payments, account recovery and privacy controls. We also use it to protect accounts, investigate bugs, prevent fraud and comply with legal obligations. Where data-protection law requires a lawful basis, we rely on performing our agreement with you, legitimate interests in operating and protecting the service, legal obligations, or consent where required.`,
      msg`Service providers process the information needed for hosting, storage, sign-in, payments and diagnostics on our behalf or, for services you use directly, under their own terms. We may disclose information when legally required or necessary to protect people's rights and safety. If ownership of the service changes, personal data may transfer with it subject to applicable law and this policy. We do not sell your personal data or share it for cross-context behavioral advertising.`,
      msg`Providers may process information outside your country. Where applicable law requires safeguards for international transfers, we use the safeguards that law requires. Contact us to ask about the providers or safeguards relevant to your information.`,
    ],
  },
  {
    heading: msg`Device storage and permissions`,
    paragraphs: [
      msg`The app stores sign-in information, preferences and a local copy of your data on your device so it can open and preserve progress without a connection. Clearing app or browser storage removes local copies and may discard changes that have not been shared. It does not delete your account or cancel a subscription.`,
      msg`Some features ask for device permissions, such as notifications or motion access for shake-to-report. You can change these permissions in your device settings. We use device storage for the app's functionality; this policy does not authorize optional tracking.`,
    ],
  },
  {
    heading: msg`Retention and your choices`,
    paragraphs: [
      msg`Account data stays available while you keep your account; inactivity alone does not erase saved progress. In Account you can request a personal-data export or confirm permanent account deletion after proving your sign-in again. An export is available for seven days. Deletion ends account access and future membership charges; it does not automatically refund prior charges.`,
      msg`We erase ordinary personal data within 30 days of confirmed account deletion, including recovery copies. Routine diagnostic trails expire after 30 days. Records kept for a specific legal obligation, such as financial records or a legal preservation requirement, may remain for that obligation's required period or until its stated end condition. They are not used to restore a deleted account.`,
      msg`Depending on your location, you may have rights to access, correct, erase, restrict or object to processing, obtain a portable copy, withdraw consent, or complain to your local data-protection authority. Use the account controls where available, or the contact link below. We may need to verify your identity before acting. We do not penalize people for exercising privacy rights.`,
    ],
  },
  {
    heading: msg`Children, security and changes`,
    paragraphs: [
      msg`The app is not directed to children under 13. If you believe a child has provided personal data without any consent required by law, contact us so we can investigate and take appropriate action.`,
      msg`We use technical and organizational measures to protect information, but no system guarantees absolute security. Report a security concern using the contact link below.`,
      msg`We will publish changes here with an updated effective date. If a change requires additional notice or consent under applicable law, we will provide it before that change takes effect.`,
    ],
  },
] as const;
