import { isStaleBundleError } from "./staleBundle";

describe("isStaleBundleError", () => {
  it("recognises a screen file that failed to download", () => {
    const e = new Error("Loading module https://lexxbridge.app/_expo/static/js/web/message-backup-abc.js failed.\n(error: …)");
    e.name = "AsyncRequireError";
    expect(isStaleBundleError(e)).toBe(true);
    expect(isStaleBundleError(new Error("Failed to fetch dynamically imported module: /x.js"))).toBe(true);
  });

  it("leaves ordinary render errors alone", () => {
    expect(isStaleBundleError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false);
    expect(isStaleBundleError(undefined)).toBe(false);
  });
});
