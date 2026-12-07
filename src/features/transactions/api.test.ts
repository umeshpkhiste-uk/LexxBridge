import { createTransaction, listTransactionsForClient } from "./api";

const inserted: Record<string, unknown>[] = [];
const mockStored = Array.from({ length: 2500 }, (_, i) => ({ id: `t${i}` }));
const mockRanges: [number, number][] = [];
jest.mock("@/shared/lib/supabase", () => ({
  supabase: {
    auth: { getUser: jest.fn(async () => ({ data: { user: { id: "me" } }, error: null })) },
    from: () => {
      // A read: select/eq/order chain ending in range(from, to), like PostgREST.
      const read = {
        select: () => read,
        eq: () => read,
        order: () => read,
        single: async () => ({ data: inserted[inserted.length - 1], error: null }),
        range: async (from: number, to: number) => {
          mockRanges.push([from, to]);
          return { data: mockStored.slice(from, to + 1), error: null };
        },
      };
      return {
        ...read,
        insert: (row: Record<string, unknown>) => {
          // A resend of an id already saved: Postgres' unique violation.
          if (row.id && inserted.some((r) => r.id === row.id)) {
            return { select: () => ({ single: async () => ({ data: null, error: { code: "23505", message: "duplicate key" } }) }) };
          }
          inserted.push(row);
          return { select: () => ({ single: async () => ({ data: row, error: null }) }) };
        },
      };
    },
  },
}));

describe("listTransactionsForClient", () => {
  // Totals and statements are computed from this list: it must never stop
  // at a row cap (it was limited to 100, which understated payments).
  it("returns every transaction, a page at a time", async () => {
    const rows = await listTransactionsForClient("client");
    expect(rows).toHaveLength(2500);
    expect(mockRanges).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
});

describe("createTransaction", () => {
  // Regression: toISOString() (UTC) saved dates picked in India a day early —
  // 3 Dec 00:30 IST is 2 Dec in UTC. Only detectable when tests run east of UTC.
  it("saves the transaction date as the local calendar day", async () => {
    await createTransaction({ type: "income", category: "Fee", amount: 100, transactionDate: new Date(2026, 11, 3, 0, 30) });
    expect(inserted[0].transaction_date).toBe("2026-12-03");
  });
});

describe("createTransaction resend", () => {
  it("returns the saved entry instead of adding it twice", async () => {
    const input = { id: "fixed-id", type: "income" as const, category: "Fee", amount: 500 };
    const before = inserted.length;
    await createTransaction(input);
    const again = await createTransaction(input);
    expect(inserted.length - before).toBe(1);
    expect(again.id).toBe("fixed-id");
  });
});
