# Changelog

What changed for users in each release. Newest first. Add a line under **Unreleased** with every
user-visible change; when a phone build ships, rename it to the version and date
(`app.json` → `expo.version`).

## Unreleased

### Added
- lexxbridge.com: a custom 404 page, full social-preview tags on every page (WhatsApp/LinkedIn/X cards), an iPhone home-screen icon, and cookieless Vercel Web Analytics. Privacy Policy (all languages) now says Vercel counts page visits without cookies on lexxbridge.com and lexxbridge.app. The site logo file is 82% smaller.
- lexxbridge.com/privacy, /terms, /refund and /delete-account: the policies as plain web pages (generated from the app text by scripts/legal-pages.mjs). The website links to these instead of the web app.
- About → Open-source licenses (notices for all 201 bundled packages, also at lexxbridge.com/licenses.txt).
- Terms: how to report content, with the IT Rules 2021 timelines (acknowledge in 24 h, resolve in 15 days). Privacy Policy: no AI training on user data, ImprovMX and YouTube listed as processors, no cookies on lexxbridge.com.
- Hindi and Marathi across the app; it follows the phone's language.
- Monthly subscription (Razorpay, web) and the free plan's 5-client limit.
- Sign in with an SMS code for verified mobile numbers (off until an SMS provider is set up).
- Quick actions menu from the + button; today marked in the calendars.
- Loading, slow-network, error and crash screens.
- Refund & Cancellation Policy.
- Legal pages and the website use support@lexxbridge.app (general) and grievance@lexxbridge.app (Terms, grievances) instead of a Gmail address.
- Privacy Policy names the Grievance Officer (Deepalli Kkhiste, grievance@lexxbridge.app).
- Privacy Policy states data is stored in India (Mumbai), backups are kept up to 30 days, and how long the Bar Council ID photo is kept.
- Terms: verification is optional with no deadline, and users are solely responsible for the documents they upload; Privacy Policy lists the verification details collected.
- After the first login on a phone, the app offers once to set a 6-digit MPIN, then fingerprint / Face ID, so later opens skip the password.

### Changed
- The app is about 4 MB smaller: it no longer bundles 18 icon fonts it never used (only Ionicons is used).
- Marking a hearing completed: the "Next hearing" date can't be today; choosing today shows "The next hearing can't be today. Choose a later date."
- Monthly plan price lowered from ₹499 to ₹299 a month (website; the app shows the live Razorpay plan price).
- Expo packages updated to the versions SDK 58 expects; critical/high dependency advisories resolved.
- Admin is reached only through its link; admin accounts have no profile; admin blocking removed.
- Photos are resized and compressed before upload.
- Failed phone notifications are retried for 5 minutes.
- A post or comment reported by 3 different advocates is hidden until reviewed.
- A Bar Council number can be verified for one advocate only; the admin is warned about duplicate claims.
- Screens fail fast while the server is down instead of each waiting 20 seconds.
- The sign-in screen no longer shows the SMS-code option while SMS login is switched off.

### Fixed
- Ledger "Mark as paid": if the list failed to reload after saving (e.g. a weak network), the dialog stayed open with an error although the payment was saved, and confirming again recorded it twice. The dialog now closes once the payment is saved, and a failed reload says so separately.
- Bar Council verification: a HEIC or WebP photo of the ID card (some Samsung phones save HEIC) was refused as "unsupported", though the app converts every photo to JPEG before uploading. It's now accepted. On the free plan with 5 clients, "Add client first" on the New case screen opened the client form, which then refused to save; it now shows the plan limit straight away, like the other Add client buttons.
- To-do reminders: a to-do added to today's list never got its 9 AM reminder, because reminders skipped any to-do whose date (midnight) had already begun. Today's to-dos are now reminded at 9 AM if that time hasn't passed.
- To-Do: adding, ticking off or deleting a to-do didn't update the dots on the month calendar until you left the screen and came back. An amount above ₹9,99,99,99,999 (₹999 crore) (e.g. an extra zero) showed "Something went wrong"; it now says the amount is too large.
- Calculator: after 10 ÷ 3, carrying on with "× 3" gave 9.9999 instead of 10 (it reused the rounded number on screen), and "+/−" on "Error" showed "-Error". Searching clients, cases or advocates for "_" or "%" matched everything; those characters are now searched for as typed. An old link to a client whose cases are all archived opened "New case" instead of their case.
- Chats after a block (either way): the message box still showed, and every message failed with "Something went wrong" and kept retrying. It now says "You blocked this advocate…" or "You can't send messages in this chat" instead. The chat header's "typing…", "online" and "tap for profile" are translated too.
- Hindi/Marathi: the Calendar screen title and the "complain to the Data Protection Board of India" line on the privacy complaint screen were in English.
- Android: after photo or camera access was refused twice (Android then stops asking), the chat, receipt, client-photo and profile-photo screens only said "Permission needed" with no way forward. They now offer "Open Settings", like the post screen.
- Deleting a payment entry: dismissing the "Delete?" confirmation by tapping outside (Android) left the delete button not responding until you left the screen. It now counts as Cancel.
- Website: clicking outside a pop-up or pressing Escape closed it without doing anything (e.g. you stayed on the hand-over screen after handing a case over). It now acts like "Cancel", or like the only button, as on Android.
- Permissions: the first time you open the gallery, the app now asks "Allow LexxBridge to access your photos?" (Allow / Don't allow) before the picker opens; Allow is remembered. On Android 14+, after notifications are allowed, the app asks once to turn on "Alarms & reminders" so hearing reminders arrive on time. Camera and notifications already used the system prompt the first time.
- Android build: removed the "read all photos" permission (READ_MEDIA_IMAGES) that the screenshot-blocking library added for a feature the app doesn't use. Google Play rejects apps that declare it without a core need; photo picking uses Android's photo picker and doesn't need it.
- Android, with an app lock or fingerprint login: attaching a photo or file, sharing a statement or making a call asked for the PIN on return and lost the screen you were on (and the picked file), because Android counts the picker as leaving the app. The lock now comes back only after more than 60 seconds away.
- Android: tapping outside a pop-up (or pressing Back) closed it without doing anything, so after marking a case as handed over, saving a nominee, sending feedback or setting an app-lock PIN you were left on that screen (and could hand the case over again). Tapping outside now acts like "Cancel", or like the only button.
- Android: hearing, meeting and to-do reminders could arrive late (Android delays inexact alarms on an idle phone). The app now asks Android for exact alarms; on Android 12–13 they fire on time. Takes effect from the next phone build.
- An advocate who blocked you: their profile showed Connect and Follow, which then failed with a general error. It now shows "Profile not available", like a private profile. That screen's explanation line is also translated.
- iPhone: the Call buttons (client list, chat, connections, old clients) and "Send statement by SMS" did nothing, because phone numbers are saved with spaces and iOS refuses a link with spaces. The spaces are now removed from the link.
- Bar Council verification: approving or rejecting a request didn't tell the advocate anything (the app promised "we'll let you know"). They now get a notification with the result, and the reason if it was rejected; tapping it opens the Verification screen. Needs migration 0105 run in the SQL editor.
- Bar Council verification: an already-verified advocate submitting the form again lost the Verified badge (back to "Under review") without warning. The app now asks first and explains this.
- Hindi/Marathi: screen readers read an empty date box as "not set" in English.
- Security emails (password, email or phone changed) said "contact us immediately" with no way to: they now link to the password reset page and support@lexxbridge.app.
- After a sign-out on the "Restore your messages" screen, a different account signing in on the same phone was shown the previous account's restore prompt. It now only shows for the account it belongs to.
- Message backup: after choosing "Start fresh" on a new phone, the app said you could try the passphrase again from Settings → Message backup, but that screen had no way to restore (only to overwrite the backup, losing old messages for good). It now has "Restore from backup".
- Settings → Download my data on a phone: the export was shared as one long text message, which fails above about 1 MB on Android, so an account with a lot of data couldn't export. It is now shared as a file (lexxbridge-data-export.json), deleted from the phone on sign-out.
- Completing a hearing again (e.g. to add the orders later) erased its saved next hearing date, and re-entering it put a second copy of that next hearing on the calendar. Changing the next date also left the old one there. The saved date is now kept, and a changed date moves the existing next hearing.
- Hindi/Marathi: "Couldn't load photo/video. Tap to try again", and the press-and-hold labels for Edit/Call client, Add/Remove tag and Clear date, were in English.
- Hindi/Marathi: the example hints in the profile (headline, about, education, bar membership, chamber address), case client notes and client-call log boxes were in English.
- Amounts typed with Indian commas or a ₹ sign (e.g. "1,00,000" or "₹ 5,000") were rejected as invalid in agreed fee, payment, edit-entry, received and mark-as-paid boxes. They are now accepted.
- Hindi/Marathi: "No matches" in pick lists and "Network is slow. Still loading…" on photos and videos were in English.
- Declining the privacy policy on the consent screen signed you out of every phone and browser; it now signs out only the one you are using, like Log out.
- Website: posting a video always failed (the phone-only upload was used). Posts: if a video upload failed, the photo already uploaded was left on the server; post files now upload from storage on phones instead of all at once in memory; the "one photo or one video (up to 50 MB)" hint is translated.
- Blocking: a blocked advocate still appeared in search and "suggested" to the person who blocked them, and the blocker still appeared to them. Both are now left out, in both directions.
- Connections: with a few hundred connections the list failed to load (the request got too long). It now loads in batches.
- Private profiles: opening the app briefly showed you as online (green dot) to other advocates until your privacy setting loaded. You are now only shown online when your profile is public.
- Hindi/Marathi: the Cancel button on the Face ID/fingerprint prompt and on the delete-payment confirmation, and the "saved login" message when no saved login is left, were in English.
- App lock: after 3 wrong PINs or patterns, closing the app at the "locked" message and reopening it gave more guesses, and the right PIN still opened the app. Once locked out, only a password login (or Face ID/fingerprint) opens it now. The "Use Face ID" link on the lock screen also follows the app language.
- Deleting your account now always cancels a Razorpay subscription that could still charge, including one set up during the trial or one whose renewal reached the server late. Before, only a subscription showing as "Monthly plan" was cancelled, so in those cases the account was deleted and billing could continue.
- Chats list: a first message from someone new (or a reply in a chat older than your 100 most recent) didn't appear until you left the screen and came back, and with no chats yet nothing updated live. It now shows straight away.
- Advocates with more than 100 cases: Home showed only the 100 newest (so an older case with a hearing tomorrow was missing, the count said "100 cases", and Home search couldn't find it), and the Cases tab stopped there too. The new-case client list stopped at 200 clients, hiding later names. Both now load up to 1000.
- Uploading a large case document (e.g. a 40 MB scanned PDF) on a phone loaded the whole file into memory several times over and could crash the app on low-memory phones. It's now sent straight from storage, like post videos.
- Uploading a case document over 50 MB failed with "Something went wrong"; it now says "Files must be under 50 MB" (in the app language) before uploading anything.
- Case documents, chat files and post attachments: the file picker offered any file, but only PDF, Word, Excel, PowerPoint, text, CSV, images and ZIP can be uploaded, so e.g. an audio recording or video failed with "Something went wrong". The picker now offers only the files that can be uploaded.
- The "send the client a WhatsApp payment reminder" prompt came up on every hearing edit (even just fixing the courtroom) and for hearings recorded after they happened (telling the client a past date). It now comes up only for a new or moved hearing date that's still ahead.
- Turning Notifications off on your profile left payment reminders ("Hearing tomorrow — ₹X pending") scheduled until the app was next reopened; they now stop (and come back) straight away, like the other reminders.
- Deleting your account left your private messaging key on the phone; it's now removed with the rest of the account's data on the device.
- Every payment statement or case summary PDF you shared stayed on the phone in the app's cache (two copies, with client names and amounts), even after signing out. The extra copy is now deleted at once and the shared one on sign-out.
- Chat photos and files you had opened stayed on the phone, decrypted, in the app's cache after signing out or deleting your account. They're now deleted on sign-out.
- Secure messaging with two accounts on one phone or browser: the second account reused the first account's encryption key (publishing it as its own and, with backup on, backing it up), and was never offered its own message backup. Each account now has its own key on the device; the existing key stays with the first account to open the app after this update.
- After tapping a notification, signing out and back in (or switching account) without closing the app jumped to that old notification's screen again.
- Tapping a to-do reminder opened the Calendar on that day, which doesn't show to-dos; it now opens that day's to-do list.
- Settings → Theme on Android: the picker had four buttons (System, Light, Dark, Cancel) but Android's alert shows at most three, so one was missing. It's now a bottom sheet with all three themes (tap outside to cancel).
- Subscriptions: if Razorpay delivered the "authenticated" notice after "activated" within the same second, a subscriber who had just paid could show as unpaid until the next monthly renewal. The earlier status no longer overrides an active one (razorpay-webhook).
- Searching cases, clients or advocates: typing quickly on a slow connection could leave an earlier search's results on screen, and clearing the advocate search box could bring old results back. Only the current search's results now show. Hindi and Marathi: the "… · choose a case" title when opening a client with several cases was in English.
- Calendar and the day's to-do list: flipping months or days quickly on a slow connection could show an earlier month's hearings and meetings, or an earlier day's to-dos, under the one selected. Only the latest one now shows.
- Log out signed you out on every device, not just this one, whenever Face ID or an app lock wasn't set (always on the web): logging out of lexxbridge.app on a computer also logged out your phone. It now signs out only the device you're on; Settings → "Sign out other devices" still signs out the rest.
- Opening a sign-up confirmation or password-reset link with no internet said the link had expired, so people requested a new email for nothing. It now says the connection is the problem; the same link works once back online.
- Message backup: turning it off said it was off even when removing the backup failed (e.g. offline), leaving the encrypted key backup on the server. It now shows an error so you can try again.
- Chat: a long message in Hindi or Marathi (over about 1,500 letters) couldn't be sent or saved after editing — encrypted, it went over the server's size limit. The message box now stops at 1,490 characters, which always fits (it allowed 2,000).
- A new post over 3,000 characters, a comment over 1,000 (on a post's own page or in the feed), a report reason over 1,000 or a Bar Council number over 100 failed with "Something went wrong"; those boxes now stop at the limit.
- Comments by an advocate you blocked (or who blocked you) still showed under posts of advocates you're both connected to; they're now hidden.
- Payment statement, custom range: picking the end date before the start date gave a statement of the start date alone, headed with the reversed range ("10 Dec – 1 Dec"). The dates are now swapped, so it covers 1–10 Dec.
- Blocking a connected advocate left you connected: they kept seeing your phone number in their Connections. Blocking now ends the connection (and any pending request) and your follow of them.
- Language setting: it offered Gujarati, Tamil, Telugu, Kannada, Bengali, Malayalam and Punjabi (when on your profile), though only a few labels are translated into them, so the app stayed almost all English. It now offers only English, Hindi and Marathi; anyone who had picked another language is back in English. English is always offered too — someone whose profile listed only Hindi or Marathi couldn't switch back to English.
- Hindi and Marathi: the last English text is translated — the hints on Forgot password, Mobile sign-in, Verification ("under review"), Help & support, the client form and the UPI field; "Log in with Face ID / Fingerprint", its prompt and its errors; "Page not found"; and screen-reader labels for the Home button and the pattern grid. The Face Unlock login button also showed a fingerprint icon in Hindi and Marathi; it now shows the face icon.
- Hindi and Marathi: the Festivals calendar showed every festival name, its description and the note at the top in English. (Its day numbers also showed the day before on a phone set to a time zone behind UTC.)
- Hindi and Marathi: Change password showed its errors ("Choose a password that's different from your current one", slow-network) in English.
- Marking a pending fee as partly received on a weak connection: if the payment reached the server but the reply was lost, tapping Save again recorded it a second time (and lowered the pending amount twice). A retry from the same screen is now recognised as the same payment.
- Marking a hearing completed with a "Next hearing" date only noted the date on the old hearing: no new hearing was scheduled, so the case showed "Not scheduled" and the date was missing from the calendar, Home and reminders. It now schedules the next hearing (same court and courtroom).
- A to-do added from a day's to-do list reminded at 11 PM the night before instead of 9 AM on its day.
- Phone reminders were only updated when the app was opened: a hearing, meeting or to-do added just before leaving the app got no reminder, and a to-do marked done or deleted still reminded, until the app was opened again. They now update on leaving the app too, and opening the app offline no longer wipes the existing reminders.
- Deleting your account, or a network post, left its photos, videos and files online at their public links, and a replaced profile photo was never removed: the app wasn't allowed to list those files, so it silently deleted none. They are now removed (0104).
- Hindi and Marathi: "Change photo" and "Save changes" on the profile screen were still in English.
- Hindi and Marathi: opening an expired or already-used sign-up / password-reset link said "That link has expired or already been used" in English.
- Hindi and Marathi: more English leftovers — "This message was deleted", "Photo" and "File" in chat previews and replies, "add a caption" under an attached file, "Total/Partial agreed amount paid" and "Total/Partial expenses refunded" entries in the ledger, the Fingerprint / Face unlock name inside the app-lock and sign-in prompts, and the PIN pad's delete key for screen readers.
- Hindi and Marathi: chats and the chat list said "Today" and "Yesterday" in English.
- Hindi and Marathi: dates and times in chats ("Saturday", "5 Dec 2026"), date and time pickers, date of birth, old clients and grievances showed English month and day names; they now follow the app language (e.g. "5 दिस॰ 2026", "शनिवार").
- Meetings in the calendar, Home's "Today" list and meeting reminders were titled with the raw type in English ("client meeting", "opposite counsel meeting"); they now use the same labels as the meeting form, in the app language.
- A hearing's status badge showed the raw word ("scheduled", "completed") in English in every language, and the calendar's day list showed a completed hearing exactly like an upcoming one. Both now show the status in the app language.
- Home's "Today" list showed hearings that had been cancelled or adjourned, and items on handed-over cases, as if they were still on; they're now left out (the calendar still shows them with their status).
- Hindi and Marathi: the "Check your email" page opened by the sign-up confirmation link, and the "Login email" label on your profile, were in English; so were screen-reader labels ("Go back", "Close menu", "Close", "Online", "Language").
- Hindi and Marathi: the Notifications list and in-app banners were in English ("Vikram Joshi sent you a message", "… commented on your post", connection requests, follows, reactions). They now follow the app language. (Phone push notifications, once set up, are still English.)
- A message that arrived (or one of yours that finished sending) in the moment a chat was still opening could be missing until the chat was reopened.
- A chat with more than 500 messages showed only its first 500 when opened, so newer messages (including new ones) were missing after reopening it. It now shows the latest 500.
- Chats list: once your chats held more than 1000 messages in total, older chats lost their last-message preview, and a chat you had deleted could stay hidden even after new messages arrived. The list also downloaded every message of every chat each time; it now loads only each chat's latest message.
- Hindi and Marathi: setting an app lock showed "Avoid a PIN of one repeated digit", "Avoid a simple sequence like 123456" and "Connect at least 4 dots" in English.
- Hindi and Marathi: 20 more messages were still in English — file and video size limits, empty post/comment, feedback length, the Bar Council ID photo format, payment page and subscription errors, "hasn't enabled secure messaging yet", the nominee form and the grievance form — and so were the categories in "Your grievances".
- Network posts with several files: if one file failed (e.g. over 20 MB), the post was cancelled but the files that had already uploaded stayed online at their public links. They are now removed too, and a file over 20 MB is refused before anything is uploaded.
- Payment reminders ("Hearing tomorrow — ₹X pending"): a reminder kept firing after its hearing was cancelled or the case handed over, and a hearing moved to a new date was reminded on the old date only. The amount shown is now also current. After signing out, the previous account's payment reminders (with case name and amount) no longer appear on the phone.
- Connections: the sender of a connection request could mark it accepted themselves (seeing the other advocate's phone number and connections-only posts without their consent). Only the person who receives a request can now accept or decline it (0103). After a request was declined, tapping Connect showed an error for both advocates forever; it now sends a new request.
- A case with more than one hearing scheduled showed "Not scheduled" once the first of them had passed; it now moves on to the next scheduled hearing within the hour (0101).
- Chat: the other person in a chat could make your messages unreadable or change when they appear to have been sent, and a sender could mark their own messages as read. Only the sender can now change a message and only the recipient can mark it read; a blocked advocate can no longer edit their old messages (0102).
- Uploading a case document whose file name had Hindi/Marathi letters or symbols like # % [ ] failed with "Invalid key". It now uploads; the document keeps its original name in the app.
- Signing out from the lock screen (including after too many wrong PIN tries) or declining the updated policies left the phone receiving that account's notifications; it now stops them. A second account signing in on the same phone now gets its notifications instead of none (0098).
- Pinning a chat that was already pinned on another device showed an error.
- Hearing reminders ("Hearing tomorrow", "Hearing in 1 hour") still fired for hearings marked cancelled, adjourned or completed, and for cases that were archived or handed over; Home's upcoming hearings and payment reminders also still listed handed-over cases. Only hearings that are still on now remind.
- Admin reports: dismissing one report of a post or comment brought it back even if the admin had removed it through another report, or 3+ other advocates still reported it; it now stays hidden in those cases (0100).
- Deleting a case or your account could leave uploaded files (case documents, receipts, the Bar Council ID photo) behind in storage if finding or removing them failed, with nothing left pointing to them. Deletion now stops with an error instead, so it can be retried.
- "Export my data" could silently leave a section out if it failed to load, and stopped at 1000 rows per section; it now includes every row or reports an error. It also now includes the parties on your cases, your communities, your account's security log and your registered devices.
- Blocking an advocate now really stops their messages: in a chat that already existed, a blocked advocate could still send messages (0099).
- A chat message sent on a weak connection could arrive twice: if it reached the server but the reply was lost, retrying (or reconnecting) sent it again. A retry is now recognised as the same message.
- A client's payment summary and statement counted only their latest 100 transactions, so a long-running client with more could show too little received and too much pending; all transactions now count.
- Deleting your account now also deletes files attached to your network posts (they were left behind).
- Chat photos and files are now end-to-end encrypted like message text, as the Privacy Policy says: each file is encrypted on the phone with its own key before upload, and its name travels inside the encrypted message, so the server stores neither the readable file nor its name. Sending a file to someone who hasn't set up secure messaging now asks them to open the app first, as text messages already did. On phones, a received file opens through the share sheet ("Open with…").
- Payment statement: after choosing a period (complete history, this month, a past month or a custom range), tapping Download PDF, WhatsApp, Email, SMS or More options did nothing. All of them work again. If creating the PDF fails on a phone, the alert now names the cause (e.g. "Couldn't create PDF (ERR_…)"), and Download PDF says so when the device can't share files instead of doing nothing.
- Old clients: tapping a case's summary download did nothing when the case couldn't be loaded (e.g. offline); it now says so.
- Hindi and Marathi: alerts that were still in English are translated — the delete-account confirmation, PDF and sharing errors, "Copied to clipboard", pop-up blocked, Google sign-in and saved-login errors.
- Subscriptions: after the monthly plan changes to a new Razorpay plan, renewals and cancellations of subscriptions on the old plan are still recorded (they were ignored).
- PDFs (payment statement, case summary) failed on Android with "Couldn't create PDF (ERR_SHARING_INVALID_ARGS)". They now open the share sheet, and the file is named after the statement or case instead of a random code.
- Payment dates were saved a day early in India: editing a payment moved it back one day on every save, and payments recorded between midnight and 5:30 AM got the previous day's date. Existing payments that had shifted are moved back to their correct dates (0094). Marking a pending fee as received between midnight and 5:30 AM also recorded the previous day; fixed (0095).
- Hearing, meeting and task reminders on the phone now appear in Hindi or Marathi when the app is set to that language (they were always English).
- Client statements (text and PDF) counted each expense twice: once as its own line and again inside "Outstanding balance (per agreed fee)".
- Colour contrast: gold text (light mode) and blue text/icons (dark mode) now meet WCAG AA 4.5:1.
- Hindi and Marathi legal pages showed an old "last updated" date; all languages now follow the English date.
- Double-tapping any button, icon, card, menu item or text link (Report, Block, Delete…) no longer runs its action twice; pressing Enter twice on sign-in sends one request.
- Security emails (password / email / phone changed) were not reaching users: they now come from lexxbridge.app.
- Admin report review asks Remove or Dismiss; Dismiss no longer restores reported content by a single tap.
- Opening the MPIN setup link no longer skips the current-PIN check when an app lock already exists.
- Deleting your account now also deletes your Bar Council ID photo; resubmitting replaces the old one.
- "Export my data" now includes comments, reactions, follows, blocks, notifications, verification, grievances, nominee, consents, subscription and reports.
- Sign-in spinner that never stopped on iPhone.
- Calendar weeks wrapping after 6 days.
- Text clipped at large accessibility sizes; small tap targets.
- Home case cards dropping to one column on the web.
- Home's "View all" cases opening the Clients list when it was last left there.
- Fee amounts breaking onto two lines in a case's Financials summary on phones.
- Clients list cutting names short and pushing the court tag out of the card.
- Long case titles running under the header icons on narrow phones (web).

## 1.0.0

First release. Earlier history is in `git log`.
