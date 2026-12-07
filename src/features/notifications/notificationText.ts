import { t } from "@/shared/i18n/instance";

// The database triggers (trg_notify_*) store notifications in English as
// "<name><phrase>". Shown in the app language by matching those phrases;
// anything else (e.g. a breach notice, a comment's text) is shown as stored.
const TITLE_PHRASES: [string, string][] = [
  [" sent you a message", "notifText.message"],
  [" commented on your post", "notifText.commented"],
  [" sent you a connection request", "notifText.connRequest"],
  [" accepted your connection request", "notifText.connAccepted"],
  [" followed you", "notifText.followed"],
  [" loved your post", "notifText.loved"],
  [" noted your post", "notifText.noted"],
  [" thanked you for your post", "notifText.thanked"],
  [" endorsed your post", "notifText.endorsed"],
];

/** Whole titles (no name in them): verification results (migration 0105). */
const TITLES: Record<string, string> = {
  "Your Bar Council verification was approved": "notifText.verifApproved",
  "Your Bar Council verification was not approved": "notifText.verifRejected",
};

const BODIES: Record<string, string> = {
  "Sent you a message": "notifText.bodyMessage",
  "Sent you a photo": "notifText.bodyPhoto",
  "Sent you a file": "notifText.bodyFile",
};

export function notificationTitle(title: string): string {
  if (TITLES[title]) return t(TITLES[title]);
  for (const [phrase, key] of TITLE_PHRASES) {
    if (title.endsWith(phrase)) {
      const name = title.slice(0, -phrase.length);
      return t(key, { name: name === "Someone" ? t("notifText.someone") : name });
    }
  }
  return title;
}

export function notificationBody(body: string): string {
  return BODIES[body] ? t(BODIES[body]) : body;
}
