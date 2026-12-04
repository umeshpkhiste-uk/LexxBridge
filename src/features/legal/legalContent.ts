/** Structured copy for the public /legal/* pages. Keep this in sync with the
 * canonical markdown in the repo's legal/ folder — this is the version that
 * actually ships in the app and on the web, which is what Google Play's
 * reviewer and users will read.
 *
 * Hindi and Marathi translations live in ./translations/ (DPDP Act §5(3)).
 * Any change here must be made there too — translations.test.ts fails if
 * their structure drifts from this file, but it can't check the wording. */

export const LEGAL_UPDATED = "4 December 2026";
export const SUPPORT_EMAIL = "support@lexxbridge.app";
export const COMPANY_NAME = "LexxBridge";
export const GRIEVANCE_OFFICER = "Deepalli Kkhiste";
export const GRIEVANCE_EMAIL = "grievance@lexxbridge.app";

export type LegalSection = { heading: string; paragraphs: string[] };

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: "1. Who we are",
    paragraphs: [
      `LexxBridge is developed and operated by ${COMPANY_NAME}. Contact us at ${SUPPORT_EMAIL} for any privacy question or request.`,
    ],
  },
  {
    heading: "2. Information we collect",
    paragraphs: [
      "Information you provide directly:",
      "• Account details — name, email, phone number, password (stored hashed, never in plain text).",
      "• Professional profile — headline, bio, practice areas, courts, city, photo, and optionally date of birth and address.",
      "• Client & case data — client names, contacts, case numbers, hearings, tasks, meeting notes and fee/payment records you enter to manage your practice. Private to your account by default.",
      "• Messages — chats with other advocates. Messages are end-to-end encrypted: the key is generated on your device, and we cannot read message content. If you turn on Message backup, we store only an encrypted copy of your key, locked with a passphrase that never leaves your device — so messages stay end-to-end encrypted and nobody with database access, including an admin, can read them.",
      "• Files & photos — documents, receipts and images you attach to cases, chats, posts or your profile.",
      "• Verification details (optional) — if you apply for the Verified badge: your Bar Council enrolment number, State Bar Council and a photo of your Bar Council ID or enrolment certificate. Used only to review your request, and seen only by you and our verification reviewer. Verification is optional and has no deadline — you can use LexxBridge without it.",
      "• Support requests — anything you send us directly.",
      "Information collected automatically:",
      "• Usage & diagnostic data — device type, OS, app version, crash/error logs, and IP address (captured in ordinary server/network logs for security, fraud prevention and troubleshooting), used to keep the app reliable and secure.",
      "• Biometric authentication — if you enable Face ID / fingerprint login, your device's OS handles the match locally. We never receive, store or transmit biometric data.",
      "We do not collect location data and do not use advertising SDKs or advertising identifiers.",
    ],
  },
  {
    heading: "3. How we use information",
    paragraphs: [
      "We use this information to provide and secure the Service (storing your clients, cases, hearings, tasks and payments; delivering messages; sending notifications), let advocates you connect with see the profile fields you've chosen to share, send account emails and optional notifications, diagnose and fix bugs, and comply with legal obligations.",
      "We do not sell your personal information, we never use your client or case data to train any third-party AI model, and we do not use your data — including message content, client or case data — to build an advertising profile or show you targeted ads.",
      "We do not use your data — your profile, client and case records, documents, posts or messages — to train artificial-intelligence models, ours or anyone else's, and we do not sell, license or share it for that purpose.",
    ],
  },
  {
    heading: "4. Who we share information with",
    paragraphs: [
      "We use the following service providers (Data Processors) to run LexxBridge. Each processes personal data only on our behalf and only for the purpose listed:",
      "• Supabase — database, sign-in and file storage. Holds all account and practice data you store in LexxBridge.",
      "• Vercel — hosts the LexxBridge website (lexxbridge.com) and web app (lexxbridge.app). Receives standard web request data such as IP address and browser type, and counts page visits with Vercel Web Analytics, which uses no cookies and does not identify individual visitors.",
      "• Resend — sends our emails (sign-up confirmation, password reset, account notices, replies to your feedback and grievances). Receives your email address and the email's content.",
      "• Expo — delivers push notifications to your phone, through Apple Push Notification service and Google Firebase Cloud Messaging. Receives your device's push token and the notification's title and short text — never your message content, which is end-to-end encrypted.",
      "• Google and Apple — only if you choose \"Continue with Google\" or \"Continue with Apple\": they confirm your identity and share your name and email address with us.",
      "• Razorpay — processes subscription payments on lexxbridge.app. Receives your email address and the payment details you enter at checkout (card, UPI or bank). We receive only your subscription's status and renewal date — never your full card or UPI details.",
      "• ImprovMX — forwards email sent to our @lexxbridge.app addresses (such as support@ and grievance@) to our inbox. Receives the emails you send to those addresses.",
      "• YouTube (Google) — only on our website lexxbridge.com, and only if you press play on the product video: YouTube then receives your IP address and browser details. Nothing is loaded from YouTube before you press play.",
      "• Other advocates you connect with see only the profile fields you make visible, and messages you choose to send them.",
      "We don't share your client, case or financial data with anyone else, and never sell personal information. We may disclose information if required by law.",
      "Information about your clients: when you enter personal data about your clients or other people (for example a client's name, phone number or case details), you decide why and how that data is processed, so you are the Data Fiduciary for it under the Digital Personal Data Protection Act, 2023. LexxBridge processes it only on your behalf, as your Data Processor, to provide the Service to you — we never use it for any other purpose, never contact your clients, and erase it when you delete it or your account. Requests from your clients about their data should be made to you.",
    ],
  },
  {
    heading: "5. Cookies and similar technologies",
    paragraphs: [
      "The web version of LexxBridge (lexxbridge.app) uses only essential local storage (such as your session token, so you stay signed in) and no third-party advertising or tracking cookies. We do not use cookies or similar technologies to track you across other websites or apps.",
      "Our website lexxbridge.com sets no cookies and uses no analytics or tracking. Because we use only what is strictly necessary to run the Service, no cookie banner is needed; if we ever add analytics or other optional cookies, we will ask for your consent first.",
    ],
  },
  {
    heading: "6. Data security",
    paragraphs: [
      "Passwords are hashed. Chat messages are end-to-end encrypted; the optional message backup holds only your encrypted key, which nobody with database access, including an admin, can unlock or use to read your messages. Data in transit is encrypted (HTTPS/TLS) and data at rest is encrypted by our backend provider. Row-level access controls keep your clients, cases, hearings, tasks and payments visible only to your account.",
      "No system is 100% secure, and we cannot guarantee absolute security. By using the Service, you acknowledge and accept the inherent risk of unauthorized access, hacking, data breaches or data loss that can occur despite these safeguards — including risks arising from your own device, credentials or network being compromised. To the maximum extent permitted by applicable law, we are not liable for loss or unauthorized disclosure of information resulting from circumstances beyond our reasonable control, except where caused by our own gross negligence or willful misconduct, or where such liability cannot be excluded by law.",
      "This does not affect our legal obligations as a data fiduciary under India's Digital Personal Data Protection Act, 2023 — including notifying you and the relevant authority in the event of a personal data breach, as required by law.",
    ],
  },
  {
    heading: "7. Your choices and rights",
    paragraphs: [
      "From Profile → Settings in the app you can, at any time, export a full copy of your data, delete your account permanently (profile, clients, cases, hearings, documents, payments, posts, chats, connections, notifications and every uploaded file), change your profile visibility, or turn off notifications.",
      "If you can't access the app, see our account-deletion page for how to request deletion by email instead.",
      "As a Data Principal under India's Digital Personal Data Protection Act, 2023, you have the right to obtain a summary of the personal data we hold about you, to have inaccurate or incomplete data corrected and updated, to have your personal data erased, and to a readily-available means of grievance redressal (see \"Grievance Officer\" below).",
      "Withdrawing consent: you can withdraw your consent at any time from Settings → Privacy & your rights → Withdraw consent, as easily as you gave it. Because LexxBridge cannot provide any part of the Service without processing your personal data, withdrawing consent closes your account and permanently erases your data, as described above. Withdrawal does not affect processing that happened before it.",
      "Nominating someone: you can nominate a person to exercise these rights on your behalf if you die or become incapacitated, from Settings → Privacy & your rights → Nominee. Your nominee makes a request by writing to the Grievance Officer with supporting proof, which we verify against the details you saved.",
      "Complaining to the Data Protection Board of India: if you are not satisfied with how we handle a grievance, you may file a complaint with the Data Protection Board of India, which accepts complaints online through its digital platform. The Act requires you to first raise the grievance with us (see \"Grievance Officer\" below) and give us the chance to respond.",
      `Depending on where you live, you may have additional rights under laws like GDPR or the CCPA to access, correct, port or restrict your data — contact ${SUPPORT_EMAIL} to exercise them.`,
    ],
  },
  {
    heading: "8. Data retention",
    paragraphs: [
      "We keep your data while your account is active, and no longer than needed for the purpose it was collected for.",
      "When you delete your account, your profile, practice data, posts, chats and every file you uploaded (including your Bar Council ID photo) are erased from our live systems straight away. Encrypted backup copies are kept for up to 30 days, so deleted data is gone from them within 30 days.",
      "Your Bar Council ID photo is kept while your verification request is being reviewed and, if approved, while you hold the Verified badge, so we can resolve disputes about the same enrolment number. It is replaced when you submit a new request and erased when you delete your account.",
      "Where a law requires us to keep certain records (for example, payment records), we keep them only for the period that law requires.",
    ],
  },
  {
    heading: "9. Children's privacy",
    paragraphs: [
      "LexxBridge is intended for licensed advocates, lawyers and legal professionals, and is not directed at children. We do not knowingly collect information from anyone under 18.",
    ],
  },
  {
    heading: "10. International transfers",
    paragraphs: [
      "Your data is stored in India, on servers in Mumbai (Supabase, on Amazon Web Services). Some service providers listed in section 4 — such as Vercel, Resend, Expo, Google and Apple — may process limited data (for example your email address, push token or IP address) outside India. Any such transfer follows section 16 of the Digital Personal Data Protection Act, 2023, and never goes to a country the Government of India has restricted.",
    ],
  },
  {
    heading: "11. Grievance Officer",
    paragraphs: [
      "In accordance with the Information Technology Act, 2000 and the rules made thereunder, and India's Digital Personal Data Protection Act, 2023, the contact details of the Grievance Officer are provided below. If you have any complaint or grievance regarding the processing of your personal data, please write to:",
      `Grievance Officer: ${GRIEVANCE_OFFICER}\n${COMPANY_NAME}\nEmail: ${GRIEVANCE_EMAIL}`,
      "You can also raise a grievance in the app from Settings → Privacy & your rights → Privacy grievance, which gives you a reference number and lets you track its status.",
      "We will respond to every grievance within 90 days of receiving it.",
      "If you are not satisfied with our response, you may file a complaint with the Data Protection Board of India under the Digital Personal Data Protection Act, 2023, after first raising it with us as described above.",
    ],
  },
  {
    heading: "12. Changes to this policy",
    paragraphs: [
      "We may update this Privacy Policy from time to time. We'll update the date above and notify you in-app for material changes.",
    ],
  },
  {
    heading: "13. Contact us",
    paragraphs: [`${COMPANY_NAME}\nEmail: ${SUPPORT_EMAIL}`],
  },
];

export const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: "1. Who can use LexxBridge",
    paragraphs: [
      "LexxBridge is intended for licensed advocates, lawyers and legal professionals to manage clients, cases, hearings, tasks, payments and professional networking. You must be at least 18 and able to form a binding contract to use the Service, and you're responsible for the accuracy of the professional information you provide.",
      "By creating an account, you represent and warrant that you are a licensed advocate, lawyer, or otherwise authorized legal professional in good standing in your jurisdiction, or are otherwise entitled to use the Service in the capacity you've registered for, and that all information you provide is true and accurate.",
    ],
  },
  {
    heading: "2. Your account",
    paragraphs: [
      "You're responsible for keeping your login credentials and any device unlock (biometric, PIN or pattern) confidential, and for all activity under your account. Notify us immediately if you suspect unauthorized use.",
    ],
  },
  {
    heading: "3. Your content and data",
    paragraphs: [
      "You retain ownership of the client, case, hearing, task, payment and document data you enter (\"Your Content\"). You're solely responsible for its accuracy, legality, and any confidentiality obligations you owe your clients under applicable professional-conduct rules.",
      "You grant us a limited license to host, store, back up and process Your Content solely to provide and improve the Service, and confirm you have the rights and consents needed to enter any client or third-party information.",
      "Data protection roles: for personal data of your clients and other third parties that you enter into the Service, you are the Data Fiduciary and LexxBridge is your Data Processor under the Digital Personal Data Protection Act, 2023. We process that data only on your instructions — to store it and show it to you — and for no other purpose. You are responsible for having a lawful basis to process it (such as your client's consent or a legitimate use permitted by the Act, including processing necessary to enforce a legal right or claim), for giving your clients any notice the law requires, and for responding to their requests about their data. We will help you meet those obligations where we reasonably can, keep the data secure, tell you without undue delay if a personal data breach affects it, and erase it when you delete it or close your account.",
      "Chat messages are end-to-end encrypted; we cannot read them. If you lose access to the device holding your encryption key, past messages can be recovered only with the passphrase of a message backup you set up — we cannot recover them for you.",
    ],
  },
  {
    heading: "4. Acceptable use",
    paragraphs: [
      "You agree not to use the Service unlawfully or in violation of any professional-conduct rule; upload content you don't have the right to share or that is defamatory or infringing; attempt unauthorized access to another user's account or our systems; reverse-engineer or interfere with the Service; or harass, spam or impersonate others via networking/posting features. Reported content may be reviewed and removed at our discretion.",
      `To report content or behaviour that breaks these Terms or the law — including content that infringes copyright or someone's privacy — use Report in the app or email ${GRIEVANCE_EMAIL}. As required by the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021, we acknowledge complaints within 24 hours, resolve them within 15 days, and remove unlawful content within the time those Rules set.`,
    ],
  },
  {
    heading: "5. Professional networking features",
    paragraphs: [
      "Posts, connections and public profile visibility are optional and controlled by you (Public, Connections only, or Private) from Profile → Settings. We're not responsible for other users' content or conduct.",
      "We do not independently verify the professional credentials, licensing status, or identity of any advocate on the Service beyond what they self-report and, where shown, an in-app \"Verified\" status reviewed at our discretion. A Verified status (or any badge) is not a guarantee, certification, or endorsement of any advocate's competence, standing with any Bar Council, or fitness to practice — independently verify the credentials of anyone you connect, communicate or work with through the Service. LexxBridge is not a lawyer-referral service and assumes no responsibility or liability for any professional engagement, fee arrangement, co-counsel relationship, or dispute between advocates who connect through the Service.",
      "Applying for the Verified badge is optional. There is no deadline to upload verification documents, and no fixed time within which we review them or grant the badge. Verified or not, you can use the Service according to your plan (Free or paid subscription).",
      "Every user is solely responsible for the accuracy and authenticity of the information and documents they provide, including Bar Council details and verification documents. LexxBridge, its operators and administrators are not responsible or liable for any unlawful, fraudulent or improper use of the Service by any user — including a user who registered or applied for verification using false, forged or another person's details or documents — whether or not that user's profile shows a Verified status. Such misuse may lead to removal of the Verified status, suspension or termination of the account, and reporting to the appropriate authorities.",
    ],
  },
  {
    heading: "6. Payments and fee records",
    paragraphs: [
      "Payment/fee-ledger features are record-keeping tools for amounts you and your clients agree upon and receive. LexxBridge does not process, hold or transmit any actual money, and is not a payment processor, escrow agent, or party to any fee arrangement between you and your clients. This section doesn't cover the LexxBridge subscription you may buy for your own account, which is described in section 7.",
    ],
  },
  {
    heading: "7. Subscription plans and billing",
    paragraphs: [
      "New accounts get a 7-day free trial with every feature unlocked. No payment details are needed, and nothing is charged automatically when the trial ends. After the trial, the free plan allows up to 5 clients (archived clients included) and doesn't include payment reminders or fee statements; your existing records stay available. The monthly plan removes these limits. The current price is shown on the Plan & Subscription page before you pay.",
      "The monthly plan is billed in advance each month and renews automatically until you cancel. Payments are collected by our payment partner, Razorpay, through the UPI Autopay mandate or card you authorise. Prices are in Indian Rupees and include applicable taxes unless stated otherwise. LexxBridge never sees or stores your full card or UPI details.",
      "You can cancel at any time from Profile → Plan & Subscription. Cancelling stops future charges; you keep full access until the end of the month already paid for, and your account then moves to the free plan. Payments are not refundable except as set out in our Refund & Cancellation Policy.",
      "If a renewal payment fails, Razorpay may retry it; if it still fails, your account moves to the free plan and no data is deleted. We may change the price or what a plan includes with at least 30 days' notice. A price change applies to you only from your next billing month after that notice, and you may cancel before it takes effect.",
    ],
  },
  {
    heading: "8. Security, data loss and unauthorized access",
    paragraphs: [
      "We implement reasonable technical and organizational safeguards to protect the Service and Your Content — including encryption in transit and at rest, end-to-end encryption for chat messages, and row-level access controls (see our Privacy Policy, §6). However, no method of transmission or storage is completely secure, and we cannot and do not guarantee that unauthorized access, hacking, malware, device loss or theft, or other security incidents will never occur.",
      "By using the Service, you acknowledge and accept this inherent risk. To the maximum extent permitted by applicable law, LexxBridge and its developers are not liable for any loss of, unauthorized access to, or disclosure of Your Content or personal data resulting from circumstances beyond our reasonable control — including cyberattacks, hacking, phishing, compromised or shared login credentials, a lost or stolen device, or a vulnerability in a third-party service we rely on (e.g. our cloud infrastructure provider) — except where such loss results from our own gross negligence or willful misconduct, or where liability cannot be excluded under applicable law.",
      "You are solely responsible for keeping your account credentials, device, and any biometric, PIN or pattern unlock secure, and for promptly notifying us if you suspect unauthorized access to your account.",
    ],
  },
  {
    heading: "9. Availability and changes",
    paragraphs: [
      "We aim to keep the Service available and reliable but don't guarantee uninterrupted access. We may modify, suspend or discontinue any part of it, and may update these Terms from time to time; continued use after an update means you accept the revised Terms.",
    ],
  },
  {
    heading: "10. Termination",
    paragraphs: [
      "You may stop using the Service and delete your account at any time from Profile → Settings → Delete account, which permanently erases your data as described in our Privacy Policy. We may suspend or terminate accounts that violate these Terms. Deleting your account also cancels any active subscription, with no refund for the rest of the month already paid for.",
    ],
  },
  {
    heading: "11. Disclaimers",
    paragraphs: [
      "The Service is provided \"as is\" and \"as available,\" without warranties of any kind, express or implied. LexxBridge is a practice-management tool, not a source of legal advice, and doesn't review, verify or take responsibility for the legal accuracy of anything you record in it. We do not warrant that the Service will be error-free, uninterrupted, or free from viruses or other harmful components, or that any security breach, unauthorized access or data loss will never occur.",
      "LexxBridge is a record-keeping and organizational tool only. You are solely responsible for independently tracking, verifying and complying with all hearing dates, filing deadlines, limitation periods and procedural timelines applicable to your matters, including by maintaining your own independent records and calendars outside the Service. We do not guarantee that any reminder, notification or push alert will be delivered, delivered on time, or delivered at all — for reasons including network issues, device or OS settings, or app or server downtime — and LexxBridge is not liable for any missed hearing, deadline, limitation period, or other consequence resulting from a failure, delay, or absence of any in-app reminder or notification.",
      "Fee, payment and ledger figures shown in the Service (including totals, balances and client statements) are calculated automatically from the data you enter, and are provided for your convenience only. We do not warrant their accuracy for billing, accounting, tax or any other purpose, and you remain solely responsible for independently verifying all amounts before relying on them or sharing them with a client.",
    ],
  },
  {
    heading: "12. Limitation of liability",
    paragraphs: [
      "To the maximum extent permitted by applicable law, LexxBridge and its developers will not be liable for any indirect, incidental, special, consequential or exemplary damages, or for loss of data, profits, business or goodwill, or for any unauthorized access to, alteration of, or disclosure of Your Content — whether arising from breach of contract, tort, negligence or otherwise — arising from your use of the Service, even if we have been advised of the possibility of such damages. This limitation does not apply to damages caused by our own gross negligence or willful misconduct, or to any liability that cannot be limited or excluded under applicable law.",
      "Without limiting the foregoing, and to the maximum extent permitted by applicable law, LexxBridge's total aggregate liability to you for all claims arising out of or relating to these Terms or the Service — whether in contract, tort or otherwise — shall not exceed the greater of (a) the total amount, if any, you paid us for the Service in the twelve (12) months immediately preceding the event giving rise to the claim, or (b) ₹5,000 (Indian Rupees five thousand).",
    ],
  },
  {
    heading: "13. Indemnification",
    paragraphs: [
      "You agree to indemnify and hold harmless LexxBridge, its developers and affiliates from any claim, demand, loss or damage (including reasonable legal fees) arising out of: (a) Your Content or your use of the Service; (b) your violation of these Terms or any applicable law or professional-conduct rule; (c) your violation of any confidentiality obligation you owe a client or other third party; or (d) unauthorized access to your account resulting from your failure to safeguard your credentials or device.",
    ],
  },
  {
    heading: "14. Dispute resolution",
    paragraphs: [
      "Before initiating any legal proceeding against LexxBridge, you agree to first contact us at " +
        GRIEVANCE_EMAIL +
        " and give us a reasonable opportunity — at least 30 days — to resolve the dispute informally.",
      "Any dispute, controversy or claim arising out of or relating to these Terms or the Service that cannot be resolved informally shall be referred to and finally resolved by arbitration in India under the Arbitration and Conciliation Act, 1996, by a sole arbitrator appointed by mutual agreement of the parties (or, failing such agreement within 30 days, in accordance with that Act). The arbitration shall be conducted in English, and the award shall be final and binding on both parties. Nothing in this clause prevents either party from seeking urgent interim or injunctive relief from a court of competent jurisdiction.",
    ],
  },
  {
    heading: "15. Severability and entire agreement",
    paragraphs: [
      "If any provision of these Terms is held invalid, illegal or unenforceable, that provision will be limited or eliminated to the minimum extent necessary so that the remaining provisions remain in full force and effect. Our failure to enforce any right or provision of these Terms is not a waiver of that right or provision.",
      "These Terms, together with our Privacy Policy and Refund & Cancellation Policy, constitute the entire agreement between you and LexxBridge regarding the Service, and supersede any prior or contemporaneous agreements, representations or understandings, written or oral, regarding the Service.",
    ],
  },
  {
    heading: "16. Governing law",
    paragraphs: ["These Terms are governed by the laws of India, without regard to conflict-of-law principles."],
  },
  {
    heading: "17. Contact us",
    paragraphs: [`${COMPANY_NAME}\nEmail: ${GRIEVANCE_EMAIL}`],
  },
];

export const DELETE_ACCOUNT_SECTIONS: LegalSection[] = [
  {
    heading: "Option 1 — delete it yourself, in the app (immediate)",
    paragraphs: [
      "1. Open LexxBridge and sign in.",
      "2. Go to Profile → Settings → Delete account (bottom of the Account section).",
      "3. Confirm twice. This is permanent and cannot be undone.",
      "This immediately and permanently deletes your profile and login credentials; every client and case you created; hearings, tasks, meetings and notes; payment/fee-ledger records; documents and photos you uploaded; posts, comments and reactions; and chat messages, connections and notifications.",
    ],
  },
  {
    heading: "Option 2 — request deletion by email (no app access needed)",
    paragraphs: [
      `If you no longer have access to the app or your device, email ${SUPPORT_EMAIL} from the email address on your account and ask us to delete your account. Include your registered email and phone number so we can verify it's you. We'll delete your account and associated data within 30 days and confirm by email once it's done.`,
    ],
  },
  {
    heading: "What is NOT deleted",
    paragraphs: [
      "Copies in encrypted backups are kept for up to 30 days, then purged. Records we're legally required to keep (e.g. for tax, audit or legal compliance) are retained only as long as the law requires, then deleted.",
    ],
  },
  {
    heading: "Partial deletion",
    paragraphs: [
      `If you'd like specific data deleted (e.g. a single client or case) without deleting your whole account, remove it directly in the app, or email us at ${SUPPORT_EMAIL} with what you'd like removed.`,
    ],
  },
];

export const REFUND_SECTIONS: LegalSection[] = [
  {
    heading: "1. Free trial",
    paragraphs: [
      "New accounts get 7 days with every feature unlocked. No card or UPI details are needed, and nothing is charged when the trial ends — unless you choose to subscribe, your account simply moves to the free plan (up to 5 clients).",
    ],
  },
  {
    heading: "2. The monthly plan",
    paragraphs: [
      "The monthly plan is billed in advance, once a month from the day you subscribe, and renews automatically until you cancel. Payments are processed by Razorpay using the UPI Autopay mandate or card you authorise. The price is shown on the Plan & Subscription page before you pay, in Indian Rupees and including applicable taxes unless stated otherwise.",
    ],
  },
  {
    heading: "3. Cancelling",
    paragraphs: [
      "You can cancel at any time from Profile → Plan & Subscription, on lexxbridge.app or in the app. Cancelling takes effect immediately: you won't be charged again, and everything stays unlocked until the end of the month you've already paid for. After that your account moves to the free plan. Nothing is deleted.",
      "Revoking the Autopay mandate from your UPI or bank app also stops future charges; your account then moves to the free plan at the end of the paid month.",
    ],
  },
  {
    heading: "4. Refunds",
    paragraphs: [
      "Because you can cancel at any time and keep access until the end of the paid month, payments for a month that has already started are not refunded, including for days you didn't use.",
      "We will refund a payment in full if you were charged more than once for the same month; you were charged after your cancellation took effect; you were charged because of a technical error on our side; or the paid features were unavailable for most of the month because of a fault on our side.",
      `To request a refund, email ${SUPPORT_EMAIL} within 30 days of the charge, from your account's email address, with the date and amount (and the Razorpay payment ID from your receipt, if you have it). We'll reply within 7 working days. Approved refunds go back to the original payment method; your bank or card issuer usually takes 5–7 working days to show it.`,
    ],
  },
  {
    heading: "5. Failed payments",
    paragraphs: [
      "If a monthly payment fails, Razorpay may retry it over the next few days. If it still can't be collected, your account moves to the free plan. Your data stays, and you can subscribe again at any time.",
    ],
  },
  {
    heading: "6. Deleting your account",
    paragraphs: [
      "Deleting your account cancels your subscription automatically, so you won't be charged again. The rest of the month already paid for is not refunded.",
    ],
  },
  {
    heading: "7. Price changes",
    paragraphs: [
      "We'll email you at least 30 days before changing the price of your plan. The new price applies only from your next billing month after that notice, and you can cancel before then.",
    ],
  },
  {
    heading: "8. Contact us",
    paragraphs: [
      `${COMPANY_NAME}\nEmail: ${SUPPORT_EMAIL}`,
    ],
  },
];
