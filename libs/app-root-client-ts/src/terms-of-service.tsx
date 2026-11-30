import { msg } from '@lingui/core/macro';

export const TERMS_OF_SERVICE = [
  {
    heading: msg`Using the app`,
    paragraphs: [
      msg`Chris Vouga operates this app. These terms govern your use of the app, including guest use. By using it, you agree to these terms. If you do not agree, stop using the app. You must be legally able to enter this agreement, or use the app with the permission of a parent or guardian where permitted by law. The app is not directed to children under 13.`,
      msg`You may use the app for lawful personal play and its related features. These terms grant a limited right to use the service, not ownership of its software, artwork or other intellectual property. They do not grant a source-code license or authorize copying or redistributing the software.`,
    ],
  },
  {
    heading: msg`Accounts and fair play`,
    paragraphs: [
      msg`Keep your sign-in methods and devices secure and provide accurate information where it is needed. You are responsible for activity you authorize through your account. Use the account controls to manage connected sign-in methods and devices. Tell us through the contact link below if you believe your account is being misused.`,
      msg`Do not harass or threaten people, share unlawful content, infringe another person's rights, impersonate others, cheat in shared or rated play, interfere with the app, exploit vulnerabilities, bypass access restrictions or collect other people's information without a lawful basis. Do not use the app for unlawful gambling or wagering.`,
      msg`You retain rights in content you provide. You give us permission to store, process and display that content only as needed to operate and protect the app and provide the features you use, including sharing it with the people those features allow. You must have the rights needed to provide it. The Privacy Policy explains our use of personal data.`,
    ],
  },
  {
    heading: msg`Paid membership and cancellation`,
    paragraphs: [
      msg`Before you buy, checkout shows the price, currency, billing period and any applicable taxes or renewal terms. A recurring subscription renews and charges the payment method you authorize until cancelled. The payment provider's applicable terms also govern payment processing.`,
      msg`Manage or cancel membership through Billing in the app. Cancellation stops future renewals and normally leaves paid access until the current paid period ends, as shown in Billing. Deleting your account ends access immediately and stops future membership charges. Deletion does not automatically refund remaining paid time or unused membership credit.`,
      msg`Except where checkout expressly offers a refund or applicable law requires one, charges are not refundable. Nothing in these terms limits mandatory cancellation, withdrawal, refund or other consumer rights. If a charge is disputed, use the contact link below or your payment provider's dispute process. We will give any notice or choice required by law before a price change applies.`,
    ],
  },
  {
    heading: msg`Availability and ending use`,
    paragraphs: [
      msg`You can stop using the app at any time and use Account to export your personal data or permanently delete your account. Clearing device storage or uninstalling the app does not cancel a subscription. Export anything you wish to keep before confirming account deletion.`,
      msg`We may restrict activity or suspend access when reasonably necessary to address violations of these terms, fraud, security risks or legal requirements. We will give a reason and an opportunity to contact us about a mistake where lawful and practical. We may change or discontinue features, subject to any rights attached to a paid purchase and applicable law.`,
      msg`The app depends on devices, connections and outside services. We work to keep it usable, but cannot promise uninterrupted access, perfect accuracy or freedom from every error. Do not rely on game records, ratings or results for financial or other high-stakes decisions.`,
    ],
  },
  {
    heading: msg`Responsibility and your legal rights`,
    paragraphs: [
      msg`To the extent permitted by law, the app is provided as available without additional warranties. We are not responsible for losses caused by events outside our reasonable control or indirect losses that were not reasonably foreseeable. We remain responsible wherever applicable law says that responsibility cannot be excluded or limited, including mandatory consumer guarantees.`,
      msg`These terms do not waive rights you have under mandatory local law, require private arbitration, or prevent you from bringing a claim before a court or regulator with jurisdiction. Contact us first if you want to try to resolve a concern informally; doing so is not a condition of exercising your legal rights.`,
      msg`We will publish changes to these terms with an updated effective date and give any additional notice or agreement required by law. Changes do not remove rights that already arose from an earlier purchase. If a term cannot be enforced, the remaining terms continue to apply to the extent permitted by law.`,
    ],
  },
] as const;
