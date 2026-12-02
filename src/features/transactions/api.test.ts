import { createTransaction } from "./api";

const inserted: Record<string, unknown>[] = [];
jest.mock("@/shared/lib/supabase", () => ({
  supabase: {
    auth: { getUser: jest.fn(async () => ({ data: { user: { id: "me" } }, error: null })) },
    from: () => ({
      insert: (row: Record<string, unknown>) => {
        inserted.push(row);
        return { select: () => ({ single: async () => ({ data: row, error: null }) }) };
      },
    }),
  },
}));

describe("createTransaction", () => {
  // Regression: toISOString() (UTC) saved dates picked in India a day early —
  // 3 Dec 00:30 IST is 2 Dec in UTC. Only detectable when tests run east of UTC.
  it("saves the transaction date as the local calendar day", async () => {
    await createTransaction({ type: "income", category: "Fee", amount: 100, transactionDate: new Date(2026, 11, 3, 0, 30) });
    expect(inserted[0].transaction_date).toBe("2026-12-03");
  });
});
