import i18next from "@/shared/i18n/instance";
import { notificationBody, notificationTitle } from "./notificationText";

describe("notification text", () => {
  it("shows stored English notifications in the app language", async () => {
    await i18next.changeLanguage("hi");
    try {
      expect(notificationTitle("Vikram Joshi sent you a message")).toBe("Vikram Joshi ने आपको मैसेज भेजा");
      expect(notificationTitle("Someone followed you")).toBe("किसी ने आपको फ़ॉलो किया");
      expect(notificationBody("Sent you a photo")).toBe("आपको फ़ोटो भेजी");
      expect(notificationTitle("Your Bar Council verification was approved")).toBe("आपका बार काउंसिल सत्यापन स्वीकृत हो गया");
      // A breach notice or a comment's own text stays as stored.
      expect(notificationTitle("Security notice")).toBe("Security notice");
      expect(notificationBody("Very well put.")).toBe("Very well put.");
    } finally {
      await i18next.changeLanguage("en");
    }
  });

  it("is unchanged in English", () => {
    expect(notificationTitle("Ananya Deshpande commented on your post")).toBe("Ananya Deshpande commented on your post");
  });
});
