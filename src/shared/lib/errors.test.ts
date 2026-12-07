import { AMOUNT_TOO_LARGE_MESSAGE, authErrorMessage, errorCodeSuffix, friendlyErrorMessage, GENERIC_ERROR_MESSAGE, MESSAGE_KEYS, NETWORK_ERROR_MESSAGE, UserFacingError, VALIDATION_KEYS } from "./errors";
import { t } from "@/shared/i18n/instance";

describe("friendlyErrorMessage", () => {
  it.each([
    "TypeError: Failed to fetch",
    "Network request failed",
    "Load failed",
    "The request timed out. Check your connection and try again.",
    "Failed to send a request to the Edge Function",
  ])("explains a network problem: %s", (message) => {
    expect(friendlyErrorMessage(new Error(message))).toBe(NETWORK_ERROR_MESSAGE);
  });

  it.each([
    'new row violates row-level security policy for table "connections"',
    "canceling statement due to statement timeout",
    "Cannot read properties of undefined (reading 'id')",
  ])("never shows a technical error: %s", (message) => {
    expect(friendlyErrorMessage(new Error(message))).toBe(GENERIC_ERROR_MESSAGE);
  });

  it("keeps messages written for the user", () => {
    expect(friendlyErrorMessage(new UserFacingError("Message can't be empty"))).toBe("Message can't be empty");
    expect(friendlyErrorMessage(new Error("Too many posts, please wait a minute"))).toBe("Too many posts, please wait a minute");
  });

  it("leaves an already-friendly network message unchanged", () => {
    expect(friendlyErrorMessage(new Error(NETWORK_ERROR_MESSAGE))).toBe(NETWORK_ERROR_MESSAGE);
  });
});

describe("authErrorMessage", () => {
  it("is null without an error", () => expect(authErrorMessage(null)).toBeNull());

  it("explains a wrong password", () => {
    expect(authErrorMessage({ message: "Invalid login credentials", code: "invalid_credentials" })).toBe("Incorrect email or password.");
  });

  it("says which password rule failed", () => {
    expect(authErrorMessage({ message: "Password should be at least 8 characters.", code: "weak_password" })).toBe(
      "Password should be at least 8 characters.",
    );
  });

  it("explains a dropped connection", () => {
    expect(authErrorMessage({ message: "{}", name: "AuthRetryableFetchError" })).toBe(NETWORK_ERROR_MESSAGE);
  });

  it("never shows a server error", () => {
    expect(authErrorMessage({ message: "Database error querying schema", code: "unexpected_failure" })).toBe(GENERIC_ERROR_MESSAGE);
  });
});

describe("fixed message translation keys", () => {
  it("each key's English text is the message itself", () => {
    const wrong = Object.entries({ ...MESSAGE_KEYS, ...VALIDATION_KEYS }).filter(([message, key]) => t(key) !== message);
    expect(wrong).toEqual([]);
  });
});

describe("errorCodeSuffix", () => {
  it("names a native error code", () => {
    expect(errorCodeSuffix(Object.assign(new Error("x"), { code: "ERR_SHARING_MUL" }))).toBe(" (ERR_SHARING_MUL)");
  });
  it.each([new Error("x"), null, "boom", Object.assign(new Error("x"), { code: "42501 secret" })])("adds nothing otherwise: %p", (err) => {
    expect(errorCodeSuffix(err)).toBe("");
  });
});

describe("amount overflow", () => {
  it("says the amount is too large instead of the generic error", () => {
    expect(friendlyErrorMessage(new Error('numeric field overflow'))).toBe(AMOUNT_TOO_LARGE_MESSAGE);
  });
});

describe("database refusals written for the user", () => {
  it("are shown as they are, not as the generic error", () => {
    const message = "Messages can only be edited within 15 minutes of sending";
    expect(friendlyErrorMessage(new Error(message))).toBe(message);
    expect(MESSAGE_KEYS[message]).toBe("errors.editWindow");
  });
});
