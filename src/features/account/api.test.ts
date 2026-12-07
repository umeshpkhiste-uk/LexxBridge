import { exportMyData, isStillBilling } from "./api";

jest.mock("@/features/biometric/biometric", () => ({}));
jest.mock("@/features/applock/appLock", () => ({}));
jest.mock("@/features/messaging/encryption", () => ({}));
jest.mock("@/features/notifications/device", () => ({}));
jest.mock("@/features/subscription/api", () => ({}));

// Fake PostgREST: every table answers a chain ending in range(); "notifications"
// holds 2500 rows, and a table named in mockFailing returns an error.
const mockFailing = new Set<string>();
jest.mock("@/shared/lib/supabase", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "me" } }, error: null }) },
    from: (name: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        or: () => q,
        order: () => q,
        maybeSingle: async () => ({ data: { id: "me" }, error: null }),
        range: async (from: number, to: number) => {
          if (mockFailing.has(name)) return { data: null, error: { message: `${name} failed` } };
          const total = name === "notifications" ? 2500 : 1;
          return { data: Array.from({ length: Math.max(0, Math.min(to, total - 1) - from + 1) }, (_, i) => ({ n: from + i })), error: null };
        },
      };
      return q;
    },
  },
}));

describe("exportMyData", () => {
  beforeEach(() => mockFailing.clear());

  it("includes every row, past the 1000-row page size", async () => {
    const data = await exportMyData();
    expect(data.notifications).toHaveLength(2500);
    expect(data.security_log).toHaveLength(1);
    expect(data.case_participants).toHaveLength(1);
    expect(data.nominee).toEqual({ n: 0 });
  });

  it("fails instead of leaving a section out", async () => {
    mockFailing.add("transactions");
    await expect(exportMyData()).rejects.toThrow("transactions failed");
  });
});

describe("isStillBilling", () => {
  it("cancels any subscription Razorpay can still charge, whatever the plan shows", () => {
    expect(["active", "pending", "authenticated"].every(isStillBilling)).toBe(true);
    expect([null, undefined, "cancelled", "halted", "completed", "expired", "created"].some(isStillBilling)).toBe(false);
  });
});
